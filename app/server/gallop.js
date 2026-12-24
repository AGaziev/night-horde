// #730. «Шпора»: the dash ends in a gallop. The hero keeps his usual steering, runs faster,
// and the ordinary crowd ahead parts to both sides. A shove deals no damage: that is the work of «Острога».
import { GALLOP } from '../public/shared/arsenal.js';
import { round } from './smithy-native.js';
import { count } from './arsenal-effects.js';
import { brute } from './evo-common.js';
import { loose, mount, mounted } from './evo-puppet.js';

const AHEAD = 62, HALF = 34, SIDE = 60; // how far ahead, half the width of the lane, length of a shove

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
		if (other && (other.glide || other.speed >= GALLOP.speed)) return;
		q.mount = mount(room, h, q.left, { speed: GALLOP.speed, gallop: true });
		if (!q.told) {
			q.told = true;
			count(h, 'gallop');
			room.fx.push(['forgefx', h.pid, 30, round(h.x), round(h.y)]);
		}
	}
	q.left = q.mount.until - now;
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
		if (q.hit.has(e.id) || e.hold || !loose(e, now)) continue;
		const dx = e.x - h.x, dy = e.y - h.y, along = dx * ux + dy * uy, across = dy * ux - dx * uy;
		if (along < 0 || along > AHEAD + e.r || Math.abs(across) > HALF + e.r) continue;
		// Someone dead ahead goes left or right by his number, so a column splits evenly.
		const side = Math.abs(across) > 4 ? Math.sign(across) : e.id % 2 ? 1 : -1;
		const vx = -uy * side * .87 + ux * .5, vy = ux * side * .87 + uy * .5, x = e.x, y = e.y;
		e.knockT = 0; // once a gallop already limits it
		room.knock(e, x - vx, y - vy, SIDE * (brute(e) ? .5 : 1));
		if (e.x === x && e.y === y) continue; // an ally stands there
		q.hit.add(e.id);
		moved.push(e.id, round(x), round(y));
	}
	if (!moved.length) return;
	count(h, 'shoved', moved.length / 3);
	room.fx.push(['forgefx', h.pid, 31, ...moved]);
}
