// #687. How the knight's things throw the horde about. Every led body carries one short
// record for the picture: [kind, start, a, b], times in hundredths of a second.
import { hold, heldBy, pass } from './evo-puppet.js';
import { brute, ordinary } from './evo-common.js';
import { effectSource } from './arsenal-effects.js';
import { distance, round } from './smithy-native.js';

export const FALL = 1; // [air, lie]    a low somersault, then flat on the belly
export const LEAP = 2; // [air, lie]    the same, high above the crowd
export const SKY = 3; // [air, lie]     the last one off the springboard, over the whole screen
export const PRESS = 4; // [layer, side] climbs the closed gate
export const CHARGE = 5; // [0, 0]      head down into the cape
export const STACK = 6; // [place, 0]   in the living tower
export const TENT = 7; // [0, 0]        under the cape, not drawn
export const HARE = 8; // [seconds, 0]
export const RUN = 9; // [calm, 0]      hurries to the springboard and does not bite (1) or to the gate and still does (0)
export const PILE = 10; // [slot, 0]    in the heap before the shield

export const light = (e, now) => ordinary(e, now) && !brute(e);
export const free = (e, now) => !e.hold && light(e, now);
// Bodies of this hero that a stronger move may take over: pressed, running or already on the ground.
export function loose(e, h, now) {
	if (!e.hold) return light(e, now);
	const q = heldBy(e, h);
	if (!q) return false;
	return q.key === 'press' || q.key === 'run' || q.key === 'rush' || (q.key === 'fall' && now > q.data.downAt);
}

export function take(c, e, key, seconds, pose, { data, ...opts } = {}) {
	const { room, h } = c;
	if (e.hold && !heldBy(e, h)) return null;
	const o = { ghost: true, ...opts, data: { ...data, pose: [pose[0], round(room.time * 100), pose[1] ?? 0, pose[2] ?? 0] } };
	return e.hold ? pass(e, h, key, seconds, o) : hold(room, h, e, key, seconds, o);
}

// The blow is remembered at once and lands when the body gets up, so even a weak one flies the whole way.
export function tumble(c, e, to, { air = .3, lie = 1, harm = 0, from, high = false, land = null }) {
	const x = e.x, y = e.y;
	let t = 0;
	const q = take(c, e, 'fall', air + lie, [high === SKY ? SKY : high ? LEAP : FALL, round(air * 100), round(lie * 100)], {
		data: { downAt: c.room.time + air },
		move(b, dt) {
			if (t >= 1) return;
			t = Math.min(1, t + dt / Math.max(air, dt));
			b.x = x + (to.x - x) * t;
			b.y = y + (to.y - y) * t;
			if (t >= 1) land?.(b);
		},
	});
	if (q && harm) hit(c, e, harm, from);
	return !!q;
}

export const hit = (c, e, k, from) => c.room.hurtEnemy(e, c.power * k, c.h, effectSource(c.src, from));

// A body in the air drops on its neighbours: at most `n` of them sit down for a moment.
export function bowl(c, at, r, n, from, harm = .5) {
	const { room } = c, now = room.time;
	for (const e of room.grid.query(at.x, at.y, r + room.maxEnemyR, [])) {
		if (n <= 0) return;
		if (e === at || e.bowledUntil > now || !free(e, now) || distance(e, at) > r + e.r) continue;
		const d = distance(at, e) || 1;
		const to = { x: e.x + (e.x - at.x) / d * 22, y: e.y + (e.y - at.y) / d * 22 };
		if (!tumble(c, e, to, { air: .16, lie: .6, harm, from })) continue;
		e.bowledUntil = now + 1.5;
		n--;
	}
}

export function bodyRow(h) {
	const out = [];
	for (const e of h.evoHeld ?? []) if (!e.dead && e.hold?.h === h && e.hold.data?.pose) out.push(e.id, ...e.hold.data.pose);
	return out;
}

export const spark = (c, kind, p, ...more) => c.room.fx.push(['forgefx', c.h.pid, kind, round(p.x), round(p.y), ...more]);
export const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
