// #687. What the smith's moves do to a body: it flies, lies, spins, sits in the ground.
// Every pose is one hold of evo-puppet with { code, at, dir }, sent as two numbers.
import { distance, round } from './smithy-native.js';
import { brute, ordinary } from './evo-common.js';
import { clearOfHeroes, heldBy, hold, pass } from './evo-puppet.js';
import { effectSource } from './arsenal-effects.js';

export const POSE = { fly: 1, back: 2, face: 3, sit: 4, top: 5, nail: 6, pull: 7, pop: 8, flat: 9, band: 10, dance: 11 };
const TAU = Math.PI * 2;
export const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));

// Small folk only. A brute takes the blow standing.
export const small = (e, now) => !e.hold && ordinary(e, now) && !brute(e);
const mine = (e, h) => !e.dead && e.hold?.h === h && e.hold.data?.code;
export const free = (e, h, now, codes) => !e.dead && (e.hold ? !!mine(e, h) && codes.includes(e.hold.data.code) : small(e, now));

// Takes a free body or moves an own one to the next pose together with its delayed blows.
export function pose({ room, h }, e, key, code, seconds, opts = {}) {
	const now = room.time;
	const data = { code, at: now, dir: 0, ...opts.data };
	const set = { ghost: true, ...opts, data };
	const q = e.hold ? pass(e, h, key, seconds, set) : hold(room, h, e, key, seconds, set);
	if (q) (e.forgeBy ??= new Map()).set(h.pid, now); // the forge warms up at once, the blow itself comes later
	return q;
}

export function change(q, code, now, dir = q.data.dir) {
	q.data.code = code;
	q.data.at = now;
	q.data.dir = dir;
}

// A tumble with a soft landing, then `lie` seconds on the ground. `onWay` sees every step.
export function fling(c, e, a, len, seconds, lie, { code = POSE.fly, after = POSE.back, key = 'fly', onWay = null, onLand = null, gap = 60 } = {}) {
	const { room } = c, from = { x: e.x, y: e.y };
	const to = clearOfHeroes(room, { x: e.x + Math.cos(a) * len, y: e.y + Math.sin(a) * len }, gap);
	let t = 0;
	return pose(c, e, key, code, seconds + lie, {
		data: { dir: a },
		move(body, dt, q) {
			if (t >= 1) return;
			t = Math.min(1, t + dt / seconds);
			const k = 1 - (1 - t) ** 1.6;
			body.x = from.x + (to.x - from.x) * k;
			body.y = from.y + (to.y - from.y) * k;
			onWay?.(body, q);
			if (t < 1 || body.dead || body.hold !== q) return;
			change(q, after, room.time);
			onLand?.(body, q);
		},
	});
}

export const lay = (c, e, code, seconds, key = 'lie', data = {}) => pose(c, e, key, code, seconds, { data });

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

export const held = (h, key) => {
	const out = [];
	for (const e of h.evoHeld ?? []) if (!e.dead && heldBy(e, h, key)) out.push(e);
	return out;
};
