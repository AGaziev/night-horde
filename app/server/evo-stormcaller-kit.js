// #687. What the three storm moves share: one ledger of led bodies for the client,
// one way to sit an enemy down and one way to throw it.
import { round } from './smithy-native.js';
import { effectSource } from './arsenal-effects.js';
import { clearOfHeroes, heldBy, hold, pass } from './evo-puppet.js';

export const KEY = 'storm';
// Poses in the row of led bodies, public/js/evo-stormcaller.js draws them.
export const POSE = { hop: 1, step: 2, soot: 3, gulp: 4, belly: 5, fall: 6, seat: 7, toss: 8, queue: 9, run: 10, flat: 11 };
export const HOP = .42;

export const free = e => !e.dead && !e.hold;
export const mine = (e, h) => heldBy(e, h, KEY);
export const pose = (e, h) => mine(e, h)?.data?.m ?? 0;
export const crowd = (room, p, r) => room.grid.query(p.x, p.y, r + room.maxEnemyR, []);
export const big = e => !!(e.boss || e.elite || e.champion || e.def.special || e.def.body);
export const tell = (c, kind, ...rest) => c.room.fx.push(['forgefx', c.h.pid, kind, ...rest.map(round)]);
// Ready events of the game: they bring the sound, `forgefx` has none.
export const noise = (c, name, ...rest) => c.room.fx.push([name, ...rest.map(round)]);
export const hurt = (c, e, mul, id) => c.room.hurtEnemy(e, c.power * mul, c.h, effectSource(c.src, id));

// `m` is the pose, `v` a number for the drawing. Takes over a body of another storm move with its debt.
export function lead(c, e, m, seconds, opts = {}) {
	const { room, h } = c, data = { m, t: opts.at ?? room.time, v: opts.v ?? 0 };
	const o = { any: true, ...opts, data };
	return mine(e, h) ? pass(e, h, KEY, seconds, o) : hold(room, h, e, KEY, seconds, o);
}

// Up with the knees at the chin, then down on the backside. The body is carried by (dx, dy) on the way.
export function trip(c, e, sit, dx = 0, dy = 0) {
	const to = clearOfHeroes(c.room, { x: e.x + dx, y: e.y + dy }, 34);
	return lead(c, e, POSE.hop, HOP + sit, { move: glide(e, to, HOP) });
}

export function glide(e, to, seconds, wait = 0) {
	const from = { x: e.x, y: e.y };
	let t = -wait;
	return (b, dt) => {
		t += dt;
		const u = Math.min(1, Math.max(0, t / seconds));
		if (t > seconds + .1) return;
		b.x = from.x + (to.x - from.x) * u;
		b.y = from.y + (to.y - from.y) * u;
	};
}

// Flies in an arc to the point, then lies there.
export function toss(c, e, to, lie, seconds = .32, then = null) {
	const fly = glide(e, clearOfHeroes(c.room, to, 60), seconds);
	let t = 0;
	return lead(c, e, POSE.toss, seconds + lie, { v: round(seconds * 100), ghost: true, move(b, dt, q) {
		t += dt;
		fly(b, dt);
		if (t >= seconds && q.ghost) {
			q.ghost = false;
			then?.(b);
		}
	} });
}

// [id, pose, since, number] for each led body, flat.
export function bodies(h) {
	const out = [];
	for (const e of h.evoHeld ?? []) {
		const d = mine(e, h)?.data;
		if (d && !e.dead) out.push(e.id, d.m, round(d.t * 100), round(d.v));
	}
	return out.length ? out : 0;
}
