// #687, #761. How the knight's things throw the horde about. Every led body carries one short
// record for the picture: [kind, start, a, b], times in hundredths of a second.
import { hold, heldBy, pass } from './evo-puppet.js';
import { brute, ordinary } from './evo-common.js';
import { effectSource } from './arsenal-effects.js';
import { round } from './smithy-native.js';

export const FALL = 1; // [air, lie] thrown to the ground, then flat on the belly
export const PILE = 2; // [slot, 0]  in the heap before the shield

export const light = (e, now) => ordinary(e, now) && !brute(e);
export const free = (e, now) => !e.hold && light(e, now);

export function take(c, e, key, seconds, pose, { data, ...opts } = {}) {
	const { room, h } = c;
	if (e.hold && !heldBy(e, h)) return null;
	const o = { ghost: true, ...opts, data: { ...data, pose: [pose[0], round(room.time * 100), pose[1] ?? 0, pose[2] ?? 0] } };
	return e.hold ? pass(e, h, key, seconds, o) : hold(room, h, e, key, seconds, o);
}

// A blow at a led body is remembered and lands when it gets up, so even a weak one flies the whole way.
export function tumble(c, e, to, { air = .3, lie = 1, land = null }) {
	const x = e.x, y = e.y;
	let t = 0;
	return !!take(c, e, 'fall', air + lie, [FALL, round(air * 100), round(lie * 100)], {
		move(b, dt) {
			if (t >= 1) return;
			t = Math.min(1, t + dt / Math.max(air, dt));
			b.x = x + (to.x - x) * t;
			b.y = y + (to.y - y) * t;
			if (t >= 1) land?.(b);
		},
	});
}

export const hit = (c, e, k, from) => c.room.hurtEnemy(e, c.power * k, c.h, effectSource(c.src, from));

export function bodyRow(h) {
	const out = [];
	for (const e of h.evoHeld ?? []) if (!e.dead && e.hold?.h === h && e.hold.data?.pose) out.push(e.id, ...e.hold.data.pose);
	return out;
}

export const spark = (c, kind, p, ...more) => c.room.fx.push(['forgefx', c.h.pid, kind, round(p.x), round(p.y), ...more]);
export const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
