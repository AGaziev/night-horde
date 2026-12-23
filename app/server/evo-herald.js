// #685. Three native casts share one stationary bell. A wave keeps its own
// origin, gear and clock, even after the next bell has landed.
// #687. The three moves live beside: evo-herald-hat, -ride and -tail. This file only
// tells them where the next wave starts and whom it touches.
import { distance, position, angle, round } from './smithy-native.js';
import { count, usable } from './arsenal-effects.js';
import { bodies } from './evo-herald-body.js';
import { broodRow, crown, dropHat, hatRow, stepHat } from './evo-herald-hat.js';
import { dropRide, iceRow, rideRow, startRide, stepRide } from './evo-herald-ride.js';
import { doze, dropTail, heapRow, jingleRow, stepTail, tailRow } from './evo-herald-tail.js';

const DROP = 0.13, SPEED = 465, FORK_SPEED = 370;
const MAIN = 1, FORK = 4;
const reach = (c, range) => range + 24 * (c.area - 1) + (c.b.teeth ? 76 * c.area : 0);

// Farther than this in one tick is a teleport. A rider covers more than a walker while a packet is late,
// and the last packets of the ride still come after its end.
const leap = (v, now) => (v.ride || now - v.rode < .5 ? 320 : 120);

function state({ room, s, h }) {
	if (s.evo && (s.evo.finale !== !!room.fin || distance(s.evo.last, h) > leap(s.evo, room.time))) {
		dropHat(s.evo);
		dropRide(h, s.evo);
		dropTail(h, s.evo);
		s.evo = null;
	}
	return (s.evo ??= { finale: !!room.fin, last: position(h), bell: null, waves: [], course: angle({ x: 0, y: 0 }, { x: h.fx || 1, y: h.fy || 0 }), moved: -1 });
}

// Where the big bell is when it is not on the grass.
const away = (h, v) => (v.ride ? h : v.hat);

export function aim(c, p, kind, range) {
	// A delayed copy may outlive the arsenal that queued it.
	if (c.s !== c.h.arsenalState || !usable(c.room, c.h)) return null;
	if (kind !== 'main') return undefined;
	const v = state(c), { bell } = v;
	if (v.hat && !v.ride) return v.hat;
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

function pulse(v, from, start, radius, kind, damage, src) {
	const speed = kind === FORK ? FORK_SPEED : SPEED;
	v.waves.push({
		...position(from), start, radius, kind, damage, src, speed,
		until: start + radius / speed,
		r: 0, seen: new Set(), last: new Map(),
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
	if (b.heraldHat || v.ride) {
		v.bell = null;
		const on = away(h, v);
		pulse(v, on ?? crown(c, v), room.time + (on ? 0 : DROP), radius, MAIN, damage, src);
		return true;
	}
	if (!v.bell || v.bell.beat === 3) {
		v.bell = { ...position(p), born: room.time, beat: 0 };
	}
	const bell = v.bell;
	bell.beat++;
	bell.strike = room.time + (bell.beat === 1 ? DROP : 0);
	bell.radius = radius;
	pulse(v, bell, bell.strike, radius, MAIN, damage, src);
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

function advance(c, v, q) {
	const { room, h } = c;
	const now = room.time;
	if (now < q.start || q.done) return;
	const old = q.r;
	q.r = Math.min(q.radius, (now - q.start) * q.speed);
	// Signed distances on both ticks catch a target crossing a moving front.
	// Keep the grid query independent of reactions fired by hurtEnemy.
	for (const e of room.grid.query(q.x, q.y, q.radius + room.maxEnemyR + 48, [])) {
		if (e.dead || q.seen.has(e.id)) continue;
		const d = distance(q, e);
		const before = (q.last.get(e.id) ?? d) - old, after = d - q.r;
		q.last.set(e.id, d);
		if (Math.min(before, after) > e.r || Math.max(before, after) < -e.r) continue;
		if (old >= q.radius || d - e.r > q.radius) continue;
		q.seen.add(e.id);
		if (q.kind === MAIN) doze(c, v, q, e);
		const dealt = room.hurtEnemy(e, q.damage, h, q.src);
		if (dealt > 0 && q.kind && q.seen.size <= 2) {
			(q.hits ??= []).push([round(e.x), round(e.y), round(now * 100)]);
		}
	}
	q.done = q.r === q.radius;
}

export function dash(room, h) {
	const s = h.arsenalState;
	if (h.arsenal?.heraldRide && s && usable(room, h)) startRide(room, h, state({ room, h, s }));
}

export function step(c, dt, old, api) {
	const { h, s, b } = c, now = c.room.time;
	if (!s.evo && !(b.heraldTail || b.heraldRide || b.heraldHat)) return;
	const v = state(c), moved = distance(old, h);
	v.last = position(h);
	if (moved > .5 && moved <= leap(v, now)) {
		v.moved = now;
		// The course follows the feet with a little weight, a wiggle does not shake the line.
		v.dir = angle(old, h);
		const a = v.dir - v.course;
		v.course += Math.atan2(Math.sin(a), Math.cos(a)) * Math.min(1, dt * 9);
	}
	if (b.heraldHat || v.hat || v.brood) stepHat(c, v, dt, old, api);
	if (b.heraldRide) stepRide(c, v, old, api);
	if (b.heraldTail) stepTail(c, v, dt);
	// A contact can enqueue a fork. Always finish the original pass first.
	for (let i = v.waves.length - 1; i >= 0; i--) {
		const q = v.waves[i];
		advance(c, v, q);
		if (now > q.until + 0.19) v.waves.splice(i, 1);
	}
	if (v.bell?.beat === 3 && now > v.bell.strike + 0.65) v.bell = null;
}

const live = (h, room) => {
	const v = h.arsenalState?.evo;
	return v && room && usable(room, h) && v.finale === !!room.fin ? v : null;
};

// Wire format: [bell, waves]. Static timestamps in centiseconds, no radius
// animation transmitted at snapshot frequency.
export function row(h, room) {
	const v = live(h, room);
	if (!v || (!v.bell && !v.waves.length)) return null;
	const b = v.bell;
	return [
		b ? [round(b.x), round(b.y), round(b.born * 100), b.beat, round(b.strike * 100), round(b.radius), +!!(h.arsenal.heraldRide || h.arsenal.heraldTail)] : null,
		v.waves.map(q => [round(q.x), round(q.y), round(q.start * 100), round(q.radius), q.kind, q.hits?.slice() ?? null]),
	];
}

// [hat, brood, ride, ice, sleepers, sleigh bells, thrown bodies, heaps], 0 for an idle part.
export function extraRow(h, room) {
	const v = live(h, room);
	if (!v) return null;
	const data = [hatRow(v), broodRow(v), rideRow(v), iceRow(v), tailRow(v), jingleRow(v), bodies(h), heapRow(v)];
	if (!data[6].length) data[6] = 0;
	while (data.length && !data.at(-1)) data.pop();
	return data.length ? data : null;
}
