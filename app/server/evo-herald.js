// #685. Three native casts share one stationary bell. A wave keeps its own
// origin, gear and clock, even after the next bell has landed.
// #759. The three moves live beside: evo-herald-call, -toll and -street. This file owns the bell, its waves and their clock.
import { distance, position, round } from './smithy-native.js';
import { count, effectSource, usable } from './arsenal-effects.js';
import * as call from './evo-herald-call.js';
import * as street from './evo-herald-street.js';
import * as toll from './evo-herald-toll.js';
import { hush, pushable, shove } from './evo-herald-push.js';

const DROP = 0.13, SPEED = 465, FORK_SPEED = 370, TOLL_SPEED = 640;
const MAIN = 1, FORK = 4, TOLL = 5;
const CARRY = 190; // the farthest one stroke takes a body
const LEAP = 120;  // farther than this in one tick is a teleport
const reach = (c, range) => range + [0, 78, 158, 158][c.h.smithy?.paths?.greatBell ?? 0] + 24 * (c.area - 1) + (c.b.teeth ? 76 * c.area : 0);

function state({ room, s, h }) {
	if (s.evo && (s.evo.finale !== !!room.fin || distance(s.evo.last, h) > LEAP)) s.evo = null;
	return (s.evo ??= { finale: !!room.fin, last: position(h), bell: null, waves: [], beats: 0, call: null, run: 0, toll: null, street: null, moved: -1 });
}

export function aim(c, p, kind, range) {
	// A delayed copy may outlive the arsenal that queued it.
	if (c.s !== c.h.arsenalState || !usable(c.room, c.h)) return null;
	if (kind !== 'main') return undefined;
	const v = state(c), { bell } = v;
	if (c.b.heraldCall && bell) {
		if (v.call) return null; // one arc at a time, the next stroke waits
		if (call.apart(v, c.h)) return call.target(c, v);
		p = bell;
	} else if (bell && bell.beat < 3) return bell;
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
	const speed = kind === FORK ? FORK_SPEED : kind >= TOLL ? TOLL_SPEED : SPEED;
	const wave = {
		...position(from), start, radius, kind, damage, src, speed,
		until: start + radius / speed,
		r: 0, seen: new Set(), last: new Map(), from: kind >= TOLL ? new Map() : null,
	};
	v.waves.push(wave);
	return wave;
}

function tower(at, now) {
	return { ...position(at), born: now, beat: 0, strike: now, radius: 0 };
}

// Вторичные волны наследуют бюджет исходного звона, у эха всего два поколения.
function nativeWave(c, v, at, start, radius, damage, src, volley, third = false) {
	const paths = c.h.smithy?.paths, long = third && paths?.greatBell === 3;
	const wave = pulse(v, at, start, long ? 620 * c.area : radius, MAIN, damage, src);
	wave.gold = volley.flash || long ? 2 : 1;
	wave.volley = volley;
	wave.echoRank = paths?.bellEcho ?? 0;
	wave.far = long ? radius : 0;
	return wave;
}

function bellGroup(c, v, at, start, radius, damage, src, third) {
	const rank = c.h.smithy?.paths?.belfry ?? 0;
	if (!c.h.smithy?.paths || !Object.keys(c.h.smithy.paths).length) {
		pulse(v, at, start, radius, MAIN, damage, src);
		return;
	}
	const volley = { echoRadius: 68 * c.area, hits: rank === 3 ? new Map() : null, echoes: 0, flash: !!c.h.pathFlash || rank === 3,
		thin: c.room.heroes.size >= 8 && v.thinEchoes };
	c.h.pathFlash = false;
	v.thinEchoes = !v.thinEchoes;
	const main = nativeWave(c, v, at, start, radius, damage, src, volley, third);
	main.showReply = main.echoRank === 3 && !volley.thin;
	if (!rank) return;
	const count = Math.min(2, rank);
	const old = v.oldBells ??= [];
	while (old.length < count) {
		const side = old.length ? 1 : -1;
		old.push(tower({ x: at.x + side * 86, y: at.y + 36 }, start));
	}
	for (const [index, bell] of old.entries()) {
		bell.strike = start + (rank === 3 ? 0 : (index + 1) * .18);
		const wave = nativeWave(c, v, bell, bell.strike, radius, damage * (rank === 3 ? 1 : .6), src, volley);
		wave.hidden = volley.thin && index % 2 === 0;
	}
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
	street.rang(c, v);
	if (b.heraldCall && v.bell) {
		if (call.apart(v, h)) {
			call.begin(c, v, damage, src);
			if (h.smithy?.paths?.heraldCall === 3) bellGroup(c, v, v.bell, room.time, radius, damage, src, false);
		} else {
			v.bell.strike = room.time;
			bellGroup(c, v, v.bell, room.time, radius, damage, src, ++v.beats % 3 === 0);
		}
		return true;
	}
	if (!v.bell || v.bell.beat === 3) {
		if (v.bell && v.oldBells && distance(v.bell, p) > 48) {
			v.oldBells.unshift(v.bell);
			v.oldBells.length = Math.min(v.oldBells.length, Math.min(2, h.smithy.paths.belfry));
		}
		v.bell = tower(p, room.time);
	}
	const bell = v.bell;
	bell.beat++;
	bell.strike = room.time + (bell.beat === 1 ? DROP : 0);
	bell.radius = radius;
	bellGroup(c, v, bell, bell.strike, radius, damage, src, bell.beat === 3);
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

// The stroke takes along everybody it has reached: they slide with its rim and stay behind it.
function carry(room, q) {
	for (const e of room.grid.query(q.x, q.y, q.r + room.maxEnemyR + 48, [])) {
		if (!pushable(e, room.time)) continue;
		const d = distance(q, e), from = q.from.get(e.id) ?? d;
		if (d >= q.r + e.r) continue;
		q.from.set(e.id, from);
		const to = Math.min(q.r + e.r, from + CARRY * (e.def.r > 20 ? .6 : 1));
		if (to <= d) continue;
		const nx = d > .01 ? (e.x - q.x) / d : 1, ny = d > .01 ? (e.y - q.y) / d : 0;
		shove(room, e, q.x + nx * to, q.y + ny * to);
	}
}

// Вершина уже умеет выпускать второе поколение. У одинокого босса
// один такой ответ за взмах может вернуться к источнику первого эха.
function loneBoss(room, e, r) {
	return e.boss && !e.dead && !room.grid.query(e.x, e.y, r + room.maxEnemyR, []).some(other =>
		other !== e && !other.dead && !(other.immuneT > room.time) && distance(e, other) <= r + other.r);
}

function echoFrom(c, v, q, e) {
	const volley = q.volley;
	if (!q.echoRank || volley.echoes >= 9) return;
	const returning = e.id === q.originId;
	if (q.kind === MAIN) {
		if ((volley.primary ?? 0) >= (q.echoRank === 1 ? 1 : 3)) return;
		volley.primary = (volley.primary ?? 0) + 1;
	} else {
		if (q.echoRank !== 3 || q.generation !== 1 || (q.forks ?? 0) >= 2) return;
		if (returning && (volley.returned || !loneBoss(c.room, e, q.radius))) return;
		q.forks = (q.forks ?? 0) + 1;
	}
	volley.echoes++;
	const power = returning ? (e.finLord ? .75 : .6) : .68;
	const echo = pulse(v, e, c.room.time + .18, volley.echoRadius, FORK, q.damage * power, effectSource(q.src, 'bellEcho'));
	if (returning) {
		volley.returned = true;
		echo.soloBoss = e;
	}
	volley.replyAt ??= echo.start;
	Object.assign(echo, {
		volley, echoRank: q.echoRank, originId: e.id, generation: (q.generation ?? 0) + 1,
		gold: q.echoRank === 3 || volley.flash ? 2 : 1, hidden: !returning && volley.thin && volley.echoes % 2 === 0,
	});
}

function advance(c, v, q) {
	const { room, h } = c;
	const now = room.time;
	if (now < q.start || q.done) return;
	const old = q.r;
	q.r = Math.min(q.radius, (now - q.start) * q.speed);
	if (q.kind >= TOLL) {
		carry(room, q);
		hush(room, h, p => { const d = distance(q, p); return d <= q.r + 12 && d >= old - 12; });
	}
	// Signed distances on both ticks catch a target crossing a moving front.
	// Keep the grid query independent of reactions fired by hurtEnemy.
	for (const e of room.grid.query(q.x, q.y, q.radius + room.maxEnemyR + 48, [])) {
		if (e.dead || q.seen.has(e.id) || (q.soloBoss && e !== q.soloBoss)) continue;
		const d = distance(q, e);
		const before = (q.last.get(e.id) ?? d) - old, after = d - q.r;
		q.last.set(e.id, d);
		if (Math.min(before, after) > e.r || Math.max(before, after) < -e.r) continue;
		if (old >= q.radius || d - e.r > q.radius) continue;
		q.seen.add(e.id);
		if (q.soloBoss && !loneBoss(room, e, q.radius)) continue;
		const volley = q.volley;
		if (q.kind === MAIN && volley?.hits && (volley.hits.get(e.id) ?? 0) >= 2) continue;
		const dealt = room.hurtEnemy(e, q.damage * (q.far && d > q.far ? .6 : 1), h, q.src);
		if (dealt > 0 && volley) {
			if (q.kind === MAIN && volley.hits) volley.hits.set(e.id, (volley.hits.get(e.id) ?? 0) + 1);
			echoFrom(c, v, q, e);
		}
		if (dealt > 0 && q.kind && q.kind < TOLL && q.seen.size <= 2) {
			const hit = [round(e.x), round(e.y), round(now * 100)];
			if (q.gold) hit.push(e.id);
			(q.hits ??= []).push(hit);
		}
	}
	q.done = q.r === q.radius;
}

export function dash(room, h, cast) {
	const s = h.arsenalState;
	if (h.arsenal?.heraldStreet && s && usable(room, h)) street.dash(room, h, state({ room, h, s }), cast);
}

export function step(c, dt, old) {
	const { room, h, s, b } = c, now = room.time;
	if (!s.evo && !b.heraldAlarm) return;
	const v = state(c), moved = distance(old, h);
	v.last = position(h);
	if (moved > .5 && moved <= LEAP) v.moved = now;
	const rang = (n = 1) => street.rang(c, v, n);
	const ringAt = (at, cast, damage = cast.power * 1.2) => {
		const radius = reach(cast, cast.k.range);
		bellGroup(cast, v, at, now, radius, damage, cast.src, false);
	};
	if (b.heraldCall) call.step(c, v, rang, ringAt);
	if (v.alarmBell && now >= v.alarmBell.next) {
		const bell = v.alarmBell;
		bell.strike = now;
		ringAt(bell, bell.cast);
		bell.next = now + c.k.tempo * h.mods.cdMul / c.k.rate;
		if (++bell.beat === 3) bell.until = now + .65;
	}
	if (v.alarmBell?.beat >= 3) {
		v.alarmBell.next = Infinity;
		if (now >= v.alarmBell.until) v.alarmBell = null;
	}
	if (b.heraldAlarm && moved <= LEAP) toll.step(c, v, moved, {
		rang, tower: () => { v.alarmBell = { ...tower(h, now), next: now, cast: c }; },
		ring: (cast, at, wait, r, power, n) => pulse(v, at, now + wait, r, TOLL + n, power, effectSource(cast.src, 'heraldAlarm')),
	});
	if (v.street) street.step(c, v, dt, ringAt);
	// A contact can enqueue a fork. Always finish the original pass first.
	for (let i = v.waves.length - 1; i >= 0; i--) {
		const q = v.waves[i];
		advance(c, v, q);
		if (now > q.until + 0.19) v.waves.splice(i, 1);
	}
	if (!b.heraldCall && v.bell?.beat === 3 && now > v.bell.strike + .65 && !h.smithy?.paths?.belfry) v.bell = null;
}

const live = (h, room) => {
	const v = h.arsenalState?.evo;
	return v && room && usable(room, h) && v.finale === !!room.fin ? v : null;
};

// Wire format: [bell, waves]. Static timestamps in centiseconds, no radius
// animation transmitted at snapshot frequency.
export function row(h, room) {
	const v = live(h, room);
	if (!v || (!v.bell && !v.waves.length && !v.alarmBell && !v.street?.towers && !v.oldBells?.length)) return null;
	const b = v.bell;
	const result = [
		b ? [round(b.x), round(b.y), round(b.born * 100), b.beat, round(b.strike * 100), round(b.radius), +!!h.arsenal.heraldCall] : null,
		v.waves.filter(q => !q.hidden && (!q.soloBoss || q.hits?.length)).map(q => [round(q.x), round(q.y), round(q.start * 100), round(q.radius), q.kind, q.hits?.slice() ?? null, ...(q.gold ? [q.gold] : []), ...(q.showReply && q.volley.replyAt ? [round(q.volley.replyAt * 100)] : [])]),
	];
	const others = [...(v.oldBells ?? []), ...(v.street?.towers ?? [])];
	if (v.alarmBell) others.push(v.alarmBell);
	if (v.call?.bend) others.push({ ...v.call.bend, born: v.call.born, strike: v.call.start });
	if (others.length) result.push(others.map(t => [round(t.x), round(t.y), round(t.born * 100), 1, round(t.strike * 100), 0, 1]));
	return result;
}

// [the arc between the bells, the swing of the hand bell, the street], 0 for an idle part.
export function extraRow(h, room) {
	const v = live(h, room);
	if (!v) return null;
	const data = [call.row(v), h.arsenal.heraldAlarm ? toll.row(v, h) : 0, street.row(v)];
	while (data.length && !data.at(-1)) data.pop();
	return data.length ? data : null;
}
