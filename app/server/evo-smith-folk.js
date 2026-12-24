// #687, #750. What the hammer does to a body: it flies and lies on its back.
// Every pose is one hold of evo-puppet with { code, at, dir }, sent as two numbers.
import { distance, round } from './smithy-native.js';
import { brute, ordinary } from './evo-common.js';
import { clearOfHeroes, hold, pass } from './evo-puppet.js';
import { effectSource } from './arsenal-effects.js';

export const POSE = { fly: 1, back: 2 };
const TAU = Math.PI * 2;
export const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));

// Small folk only. A brute takes the blow standing.
const small = (e, now) => !e.hold && ordinary(e, now) && !brute(e);
const mine = (e, h) => !e.dead && e.hold?.h === h && e.hold.data?.code;
export const free = (e, h, now, codes) => !e.dead && (e.hold ? !!mine(e, h) && codes.includes(e.hold.data.code) : small(e, now));

// Takes a free body or moves an own one to the next pose together with its delayed blows.
function pose({ room, h }, e, key, code, seconds, opts = {}) {
	const now = room.time;
	const data = { code, at: now, dir: 0, ...opts.data };
	const set = { ghost: true, ...opts, data };
	const q = e.hold ? pass(e, h, key, seconds, set) : hold(room, h, e, key, seconds, set);
	if (q) (e.forgeBy ??= new Map()).set(h.pid, now); // the forge warms up at once, the blow itself comes later
	return q;
}

// A tumble with a soft landing, then `lie` seconds on the ground. `onWay` sees every step.
export function fling(c, e, a, len, seconds, lie, onWay = null) {
	const { room } = c, from = { x: e.x, y: e.y };
	const to = clearOfHeroes(room, { x: e.x + Math.cos(a) * len, y: e.y + Math.sin(a) * len }, 60);
	let t = 0;
	return pose(c, e, 'fly', POSE.fly, seconds + lie, {
		data: { dir: a },
		move(body, dt, q) {
			if (t >= 1) return;
			t = Math.min(1, t + dt / seconds);
			const k = 1 - (1 - t) ** 1.6;
			body.x = from.x + (to.x - from.x) * k;
			body.y = from.y + (to.y - from.y) * k;
			onWay?.(body, q);
			if (t < 1 || body.dead || body.hold !== q) return;
			q.data.code = POSE.back;
			q.data.at = room.time;
		},
	});
}

export const splash = (c, id) => effectSource(c.src, id);

// The thickest heap around `at`. `reach` limits how far its middle may be, `lean` pulls it towards a direction.
export function heap(room, at, reach, { near = 62, lean = null, fits = e => !e.dead, big = false } = {}) {
	const list = room.grid.query(at.x, at.y, reach + near, []).filter(e => fits(e));
	const step = Math.max(1, Math.ceil(list.length / 26));
	let best = null, score = -Infinity;
	for (let i = 0; i < list.length; i += step) {
		const e = list[i], d = distance(at, e);
		if (d > reach) continue;
		let n = big && (e.boss || e.elite || e.champion) ? 40 : 0;
		for (const o of list) if (Math.abs(o.x - e.x) < near && Math.abs(o.y - e.y) < near) n++;
		if (lean !== null) n += .9 * Math.cos(Math.atan2(e.y - at.y, e.x - at.x) - lean);
		n -= d / reach * .5;
		if (n > score) { score = n; best = e; }
	}
	return best;
}

// Two numbers for each led body: id, then pose, sixteenth of a turn and the moment it began.
const PACK = 1e6;
export function folkRow(h) {
	const out = [];
	for (const e of h.evoHeld ?? []) {
		const d = mine(e, h) && e.hold.data;
		if (d) out.push(e.id, (d.code * 16 + (round(d.dir / TAU * 16) & 15)) * PACK + round(d.at * 100));
	}
	return out.length ? out : 0;
}
