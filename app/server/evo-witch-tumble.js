// #687. The common answer of the crowd to the witch's pranks: a body flies head over heels,
// lies on its back for a moment and only then pays every blow it owes.
import { ENEMIES } from '../public/shared/content.js';
import { distance } from './smithy-native.js';
import { brute, ordinary } from './evo-common.js';
import { clearOfHeroes, flight, held, hold, owedTo, pass } from './evo-puppet.js';

const AIR = .42;
const cs = t => Math.round(100 * t);

// Small and shapeless: a hat or a broom hides them completely.
export const winged = e => e.def === ENEMIES.bat || e.def === ENEMIES.wisp;
export const light = (e, now) => ordinary(e, now) && !brute(e);

// `blow` is a damage the body receives together with everything it has collected before.
export function tumble(c, e, dir, len, rest, blow = 0, src = c.src) {
	const { room, h } = c, now = room.time, l = Math.hypot(dir.x, dir.y) || 1;
	const to = clearOfHeroes(room, { x: e.x + dir.x / l * len, y: e.y + dir.y / l * len }, 56);
	const opts = { ghost: true, move: flight(e, to, AIR, () => {}), data: { from: now, land: now + AIR, mode: 0 } };
	const time = AIR + rest;
	const q = e.hold ? pass(e, h, 'tumble', time, opts) : hold(room, h, e, 'tumble', time, opts);
	if (blow) room.hurtEnemy(e, blow, h, src);
	// The doomed do not lie about: the crystals come out while the player still looks there.
	if (q && owedTo(e) >= e.hp) q.until = now + AIR + Math.min(rest, .22);
	return q;
}

// Lead a body by an arc to a point and keep it there, out of sight if the mode says so.
export function gather(c, e, to, air, seconds, mode, key) {
	const { room, h } = c, now = room.time;
	const opts = { ghost: true, move: flight(e, to, air, () => {}), data: { from: now, land: now + air, mode } };
	return e.hold ? pass(e, h, key, seconds, opts) : hold(room, h, e, key, seconds, opts);
}

// [id, start, landing, mode] for each airborne or lying body. Constant until it is let go.
// Modes: 0 tumbles and lies, 1 leaps into the heap, 2 is on the tongue, 3 is inside the toad.
export function bodies(h) {
	const out = [];
	for (const e of held(h)) {
		const d = e.hold.data;
		if (d?.from !== undefined) out.push(e.id, cs(d.from), cs(d.land), d.mode);
	}
	return out.length ? out : 0;
}

// The point with the most ordinary bodies around, looked for near `at`.
export function thickest(room, at, r) {
	let best = null, most = 0;
	const near = room.grid.query(at.x, at.y, r, []).filter(e => light(e, room.time) && !e.hold && distance(e, at) <= r);
	for (let i = 0; i < near.length; i += Math.ceil(near.length / 14)) {
		let n = 0;
		for (const o of near) if (distance(o, near[i]) < 90) n++;
		if (n > most) { most = n; best = near[i]; }
	}
	return best && { x: best.x, y: best.y, n: most };
}
