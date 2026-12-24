// #687. What the three spear moves share: which bodies they may take, how a body
// flies, tumbles and gets up, and what counts as a sharp turn.
import { distance, round } from './smithy-native.js';
import { effectSource } from './arsenal-effects.js';
import { brute, ordinary } from './evo-common.js';
import { clearOfHeroes, heldBy, hold, owedTo, pass } from './evo-puppet.js';

export const DOWN = 'spearDown', ASIDE = 'spearAside';
const LEAP = .34, TURN = Math.cos(55 * Math.PI / 180);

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

// A body thrown aside by the wedge may be caught by the next move before it recovers.
export function take(c, e, key, seconds, opts) {
	const { room, h } = c;
	if (e.dead || e.spearRest > room.time) return null;
	if (heldBy(e, h, ASIDE)) return pass(e, h, key, seconds, opts);
	return walker(e, room.time) ? hold(room, h, e, key, seconds, opts) : null;
}

// From one spear move to another, together with the blows it owes.
export const move = (c, e, key, seconds, opts) => pass(e, c.h, key, seconds, opts);

// Flies to a point, lies there, takes the blow and gets up. The blow waits for the landing:
// a weak body still completes its fall. `rest`: how long no spear move picks it up again.
export function tumble(c, e, to, { lie = 1, dmg = 0, id, rest = 0, leap = LEAP } = {}) {
	const { room, h } = c, now = room.time, from = { x: e.x, y: e.y };
	const at = clearOfHeroes(room, to);
	const data = { t0: now, land: now + leap, down: false };
	const fly = (b, dt, q) => {
		const k = Math.min(1, (room.time - now) / leap);
		pin(room, b);
		if (k < 1 || !data.down) {
			b.x = from.x + (at.x - from.x) * k;
			b.y = from.y + (at.y - from.y) * k;
		}
		if (k < 1) return;
		if (!data.down) { data.down = true; q.ghost = false; }
		if (room.time > data.land + .4 && owedTo(b) >= b.hp) q.until = room.time;
	};
	const opts = { ghost: true, move: fly, data };
	const q = e.hold ? (e.hold.h === h ? pass(e, h, DOWN, leap + lie, opts) : null) : hold(room, h, e, DOWN, leap + lie, opts);
	if (e.dead) return false;
	e.spearRest = now + leap + lie + rest;
	if (dmg) strike(c, e, dmg, id);
	return !!q;
}

// Bodies in the air and on the ground: [id, landing time, ...]. The client needs nothing else.
export function fallen(h, now) {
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

// The direction of the run 0.15 s ago against the present one. Fresh packets only: a single 45°
// step of the keyboard is a curve, two of them at once are a turn.
export function turning(c, old) {
	const { room, h, s } = c, now = room.time, v = s.spearPath ??= { list: [], at: -1 };
	const len = distance(old, h);
	if (len > 120 || h.dash || h.dashPath) { v.list.length = 0; return null; }
	if (len < .5) return null;
	const dir = { x: (h.x - old.x) / len, y: (h.y - old.y) / len };
	while (v.list.length && v.list[0].t < now - .45) v.list.shift();
	const before = v.list.findLast(p => p.t <= now - .13) ?? null;
	v.list.push({ t: now, ...dir });
	if (!before || now - v.at < .3 || dot(before, dir) > TURN) return null;
	v.at = now;
	return { from: { x: before.x, y: before.y }, to: dir };
}

// A real stop, one per run: a missing packet is not a stop.
export function halted(c) {
	const { h, s, room } = c;
	return s.still >= .16 - 1e-8 && h.lastPosStill && room.time - h.lastPosT < .3 && !h.dash && !h.dashPath;
}
