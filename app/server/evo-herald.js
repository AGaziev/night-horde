// #685. Three native casts share one stationary bell. A wave keeps its own
// origin, gear and clock, even after the next bell has landed.
import { angle, distance, position, round } from './smithy-native.js';
import { count, effectSource, usable } from './arsenal-effects.js';

const DROP = 0.13;
const EXTRA = 165;
const TURN = 0.09;
const MAIN = 1, CHIME = 2, REPRISE = 3, FORK = 4;
const reach = (c, range) => range + 24 * (c.area - 1) + (c.b.teeth ? 76 * c.area : 0);

function state({ room, s, h }) {
	if (s.evo && (s.evo.finale !== !!room.fin || distance(s.evo.last, h) > 120)) s.evo = null;
	return (s.evo ??= { finale: !!room.fin, last: position(h), bell: null, waves: [] });
}

export function aim(c, p, kind, range) {
	// A delayed copy may outlive the arsenal that queued it.
	if (c.s !== c.h.arsenalState || !usable(c.room, c.h)) return null;
	if (kind !== 'main') return undefined;
	const { bell } = state(c);
	if (bell && bell.beat < 3) return bell;
	const r = reach(c, range);
	let best = null, min = Infinity;
	for (const e of c.room.grid.query(p.x, p.y, r + c.room.maxEnemyR, [])) {
		if (e.dead) continue;
		const d = distance(p, e);
		if (d < min && d <= r + e.r * 0.5) {
			best = e;
			min = d;
		}
	}
	return best;
}

function pulse(v, from, start, radius, kind, damage, src, dir = null) {
	const speed = kind === FORK ? 370 : dir === null ? 465 : 550;
	const end = radius + (dir === null ? 0 : EXTRA);
	const turn = start + end / speed;
	v.waves.push({
		...position(from), start, radius, kind, damage, src, dir, speed, end, turn,
		until: kind === REPRISE ? turn + TURN + end / speed : turn,
		r: 0, back: false, seen: new Set(), last: new Map(),
	});
}

export function fire(c, src) {
	const { h, b, p, room, kind } = c;
	const v = state(c), radius = reach(c, c.range);
	const damage = c.power * c.mul * (b.teeth ? 1.1 : 1.2);
	if (kind !== 'main') {
		// Spring, banner, shutter and copies strike from their own cast point.
		pulse(v, p, room.time, radius, 0, damage, src);
		return true;
	}
	if (!v.bell || v.bell.beat === 3) {
		v.bell = { ...position(p), born: room.time, beat: 0 };
	}
	const bell = v.bell;
	bell.beat++;
	bell.strike = room.time + (bell.beat === 1 ? DROP : 0);
	bell.radius = radius;
	bell.chime = !!b.chime;
	const dir = b.chime && bell.beat === 3 && distance(bell, h) > 24 ? angle(bell, h) : null;
	const type = dir === null ? MAIN : b.reprise ? REPRISE : CHIME;
	pulse(v, bell, bell.strike, radius, type, damage, src, dir);
	return true;
}

// The common arsenal invokes this only on the first successful contact.
// The small wave has no first-contact callback of its own.
export function impact(c, e, api) {
	if (!c.b.special || c.kind !== 'main' || c.s !== c.h.arsenalState) return;
	const v = c.s.evo;
	if (!v || !usable(c.room, c.h) || v.finale !== !!c.room.fin) return;
	pulse(v, e, c.room.time + 0.38, 68 * c.area, FORK, c.power * c.mul * 0.68, api.sourceFor(c));
	count(c.h, 'special');
}

function advance(c, q) {
	const { room, h } = c;
	const now = room.time;
	if (now < q.start || q.done) return;
	if (q.kind === REPRISE && q.r === q.end && !q.back) {
		if (now < q.turn + TURN) return;
		q.back = true;
		q.seen.clear();
		q.last.clear();
		q.damage *= 0.7;
		q.src = effectSource(q.src, 'reprise');
	}
	const old = q.r;
	q.r = q.back ? Math.max(0, (q.until - now) * q.speed) : Math.min(q.end, (now - q.start) * q.speed);
	// Signed distances on both ticks catch a target crossing a moving front.
	// Keep the grid query independent of reactions fired by hurtEnemy.
	for (const e of room.grid.query(q.x, q.y, q.end + room.maxEnemyR + 48, [])) {
		if (e.dead || q.seen.has(e.id)) continue;
		const d = distance(q, e);
		const before = (q.last.get(e.id) ?? d) - old, after = d - q.r;
		q.last.set(e.id, d);
		if (Math.min(before, after) > e.r || Math.max(before, after) < -e.r) continue;
		const focused = q.dir !== null && Math.cos(angle(q, e) - q.dir) >= Math.SQRT1_2;
		if (!focused && (q.back || old >= q.radius || d - e.r > q.radius)) continue;
		q.seen.add(e.id);
		const dealt = room.hurtEnemy(e, q.damage * (focused && !q.back ? 1.5 : 1), h, q.src);
		if (dealt > 0 && q.kind && q.seen.size <= 2) {
			(q.hits ??= []).push([round(e.x), round(e.y), round(now * 100)]);
		}
	}
	q.done = q.back ? q.r === 0 : q.r === q.end && q.kind !== REPRISE;
}

export function step(c) {
	if (!c.s.evo) return;
	const v = state(c), now = c.room.time;
	v.last = position(c.h);
	// A contact can enqueue a fork. Always finish the original pass first.
	for (let i = v.waves.length - 1; i >= 0; i--) {
		const q = v.waves[i];
		advance(c, q);
		if (now > q.until + 0.19) v.waves.splice(i, 1);
	}
	if (v.bell?.beat === 3 && now > v.bell.strike + 0.65) v.bell = null;
}

// Wire format: [bell, waves]. Static timestamps in centiseconds, no radius
// animation or moving preview angle transmitted at snapshot frequency.
export function row(h, room) {
	const v = h.arsenalState?.evo;
	if (!v || (!v.bell && !v.waves.length) || !room || !usable(room, h) || v.finale !== !!room.fin) return null;
	const b = v.bell;
	return [
		b ? [round(b.x), round(b.y), round(b.born * 100), b.beat, round(b.strike * 100), round(b.radius), +b.chime] : null,
		v.waves.map(q => [round(q.x), round(q.y), round(q.start * 100), round(q.radius), q.kind,
			q.dir === null ? null : round(q.dir * 1000), q.hits?.slice() ?? null]),
	];
}
