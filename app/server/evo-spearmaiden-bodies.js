// #687, #760. What the three spear moves share: which bodies they may take, how a body falls
// and gets up, and where the hero has been running.
import { distance, round } from './smithy-native.js';
import { effectSource } from './arsenal-effects.js';
import { brute, ordinary } from './evo-common.js';
import { clearOfHeroes, heldBy, hold, owedTo, pass } from './evo-puppet.js';

export const DOWN = 'spearDown', ASIDE = 'spearAside';
const LEAP = .26, KEPT = .6;

export const dot = (a, b) => a.x * b.x + a.y * b.y;
export const unit = a => ({ x: Math.cos(a), y: Math.sin(a) });
export const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
export const spin = (a, to, step) => a + Math.max(-step, Math.min(step, wrap(to - a)));
export const walker = (e, now) => ordinary(e, now) && !brute(e);
export const big = e => !e.dead && (e.boss || e.bk || e.elite || e.champion || brute(e) || e.def.body || e.def.special);
export const note = (c, kind, x, y, ...more) => c.room.fx.push(['forgefx', c.h.pid, kind, round(c.room.time * 100), round(x), round(y), ...more]);
export const strike = (c, e, mul, id) => c.room.hurtEnemy(e, c.power * mul, c.h, effectSource(c.src, id));

// A native kick shifts a body at once. For a led one that would be a jump off its place.
export const pin = (room, e) => { e.knockT = Math.max(e.knockT ?? 0, room.time + .15); };

// A body pushed aside by the point may be taken by the next move before it recovers.
export function take(c, e, key, seconds, opts) {
	const { room, h } = c;
	if (e.dead || e.spearRest > room.time) return null;
	if (heldBy(e, h, ASIDE)) return pass(e, h, key, seconds, opts);
	return walker(e, room.time) ? hold(room, h, e, key, seconds, opts) : null;
}

// Knocked to a point, lies there, takes the blow and gets up. The blow waits for the landing:
// a weak body still completes its fall. `rest`: how long the spear does not pick it up again.
export function fell(c, e, to, { lie = .8, dmg = 0, id, rest = 0, leap = LEAP } = {}) {
	const { room, h } = c, now = room.time, from = { x: e.x, y: e.y }, at = clearOfHeroes(room, to);
	const data = { t0: now, land: now + leap, down: false };
	const move = (b, dt, q) => {
		const k = Math.min(1, (room.time - now) / leap);
		pin(room, b);
		if (k < 1 || !data.down) {
			b.x = from.x + (at.x - from.x) * k;
			b.y = from.y + (at.y - from.y) * k;
		}
		if (k < 1) return;
		if (!data.down) { data.down = true; q.ghost = false; }
		if (owedTo(b) >= b.hp) q.until = room.time;
	};
	const opts = { ghost: true, move, data };
	const q = e.hold ? (e.hold.h === h ? pass(e, h, DOWN, leap + lie, opts) : null)
		: walker(e, now) ? hold(room, h, e, DOWN, leap + lie, opts) : null;
	if (e.dead) return false;
	if (q) e.spearRest = now + leap + lie + rest;
	if (dmg) strike(c, e, dmg, id);
	return !!q;
}

// Bodies in the air and on the ground: [id, landing time, ...]. The client needs nothing else.
export function fallen(h) {
	const out = [];
	for (const e of h.evoHeld ?? []) {
		const q = heldBy(e, h, DOWN);
		if (q && !e.dead && out.length < 56) out.push(e.id, round(q.data.land * 100));
	}
	return out;
}

export function near(room, p, r) {
	return room.grid.query(p.x, p.y, r + room.maxEnemyR, []);
}

// Directions of the run in the last moments, one entry for each accepted step. A dash starts a new list and is a run
// like any other, but nothing is swung before it ends.
export function track(c, old) {
	const { room, h, s } = c, now = room.time, list = s.spearPath ??= [], len = distance(old, h), dash = !!(h.dash || h.dashPath);
	if (len > 120 || dash && !s.spearRush) list.length = 0;
	s.spearRush = dash;
	if (len > 120) return null;
	while (list.length && list[0].t < now - KEPT) list.shift();
	if (len < .5) return null;
	const step = { t: now, x: (h.x - old.x) / len, y: (h.y - old.y) / len };
	list.push(step);
	return dash ? null : step;
}
// How far the present step looks away from the run `ago` seconds earlier: { from, to, by } in radians.
export function bend(c, step, ago) {
	const from = step && c.s.spearPath.findLast(p => p.t <= step.t - ago);
	return from ? { from, to: step, by: Math.acos(Math.max(-1, Math.min(1, dot(from, step)))) } : null;
}
