// #687. «Нахлобучка» and «Выводок»: a bell on somebody else's legs. It runs at the hero's shoulder,
// a turn towards it is a butt, and it rolls into the thickest part of the crowd.
import { ENEMIES } from '../public/shared/content.js';
import { distance, angle, point, position, round } from './smithy-native.js';
import { count, effectSource } from './arsenal-effects.js';
import { brute, ordinary } from './evo-common.js';
import { hold, release, clearOfHeroes } from './evo-puppet.js';
import { DUCK, KEY as BODY, free, lie, near, prey, thickest, tumble, turnTo } from './evo-herald-body.js';
import { wake } from './evo-herald-tail.js';

const KEY = 'heraldHat';
const LIFE = 3, SEAT = .13, PLACE = 70, BUTT = 44;
const ON = 1, ROLL = 2, STAND = 3, BACK = 4;
const FLIGHT = .5;
const RUN = 430, SPEED = 500, HALF = 40;
const SMALL = { run: 235, speed: 430, half: 24, life: 6, place: 78, from: 3.15, step: .5, touch: 47, roll: 330 };

const wings = e => e.def === ENEMIES.bat;

function carrier(room, h) {
	let best = null, rank = Infinity;
	for (const e of near(room, h, 320)) {
		if (e.dead || e.hold || !ordinary(e, room.time) || e.def === ENEMIES.wisp) continue;
		const d = distance(h, e), order = d + (wings(e) ? 120 : 0);
		if (d > (wings(e) ? 260 : 320) || order >= rank) continue;
		best = e;
		rank = order;
	}
	return best;
}

// Called by the main strike that would otherwise put a bell on the grass.
export function crown(c, v) {
	const { room, h } = c, e = carrier(room, h), now = room.time;
	const hat = v.hat = { ...position(h), mode: ON, e: null, born: now, until: now + LIFE, wings: false, a: 0, left: 0, seen: new Set() };
	if (e && hold(room, h, e, KEY, LIFE + 4, { ghost: true, move: (b, dt) => follow(c, v, b, dt), end: b => { if (v.hat?.e === b) v.hat.e = null; } })) {
		hat.e = e;
		hat.wings = wings(e);
		Object.assign(hat, position(e));
		// The side it comes from stays its side: no crossing under the hero's feet.
		hat.side = v.side = Math.sin(angle(h, e) - v.course) >= 0 ? 1 : -1;
		count(h, 'heraldHat');
		hatch(c, v, hat);
		return hat;
	}
	// Nobody to wear it: it waits on the grass between the hero and the nearest foe.
	const foe = c.target?.hold ? null : c.target;
	Object.assign(hat, point(h, foe ? angle(h, foe) : v.course, foe ? Math.min(62, distance(h, foe) * .6) : 62), { mode: STAND });
	count(h, 'heraldHat');
	hatch(c, v, hat);
	return hat;
}

function follow(c, v, e, dt) {
	const { room, h } = c, q = v.hat;
	if (!q || q.e !== e) return release(e);
	if (q.mode !== ON) {
		e.x = q.x;
		e.y = q.y;
		return;
	}
	if (room.time < q.born + SEAT) return;
	const spot = point(h, v.course + q.side * 2.2, PLACE);
	const d = distance(e, spot), pace = Math.max(235, 1.45 * h.speed * h.mods.speedMul) * (brute(e) ? .8 : 1);
	const len = Math.min(d, pace * dt);
	if (d > .01) {
		e.x += (spot.x - e.x) / d * len;
		e.y += (spot.y - e.y) / d * len;
	}
	Object.assign(q, position(e));
}

function strike(c, id, e, times) {
	return c.room.hurtEnemy(e, c.power * times, c.h, effectSource(c.src, id));
}

function boom(c, p, big, power = 0) {
	c.room.fx.push(['forgefx', c.h.pid, big ? 10 : 13, round(p.x), round(p.y), power]);
	const r = big ? 112 : 62;
	for (const e of near(c.room, p, r)) {
		if (e.dead || distance(p, e) > r || !free(e, c.room.time) || !ordinary(e, c.room.time)) continue;
		lie(c, e, DUCK, 0, big ? .55 : .35);
	}
}

const wall = e => !!(e.boss || e.bk || e.elite || e.champion || e.def.special || e.def.body);

// A big one with nobody else to hit: the bell goes for him from any side and keeps after him.
function giant(room, q, dir) {
	let best = null, min = 460;
	for (const e of near(room, q, 460)) {
		if (e.dead) continue;
		const d = distance(q, e);
		if (!wall(e)) {
			const turn = Math.cos(angle(q, e) - dir);
			if (d < 260 && !e.hold && turn > .5) return null;
		} else if (d < min) {
			min = d;
			best = e;
		}
	}
	return best;
}

function roll(c, v, q, dir, big) {
	const { room } = c;
	q.mode = ROLL;
	q.a = dir;
	q.goal = big ? giant(room, q, dir) : null;
	q.want = !big ? dir : q.goal ? angle(q, q.goal) : thickest(room, q, dir, { reach: 460, spread: 2.5, lane: HALF }) ?? dir;
	q.left = !big ? SMALL.roll : q.goal ? Math.max(RUN, distance(q, q.goal) + 160) : RUN;
	q.seen = new Set();
	q.big = big;
	if (q.e) q.seen.add(q.e.id);
}

function butt(c, v, dir, riding) {
	const q = v.hat;
	boom(c, q, true, +riding);
	roll(c, v, q, dir, true);
	if (riding) q.left *= 1.4;
	count(c.h, 'heraldButt');
	// The brood scatters behind its mother in a fan.
	for (const [i, s] of (v.brood ?? []).entries()) {
		if (s.mode !== ON) continue;
		s.fan = { at: c.room.time + .08 * (i + 1), a: dir + [.62, -.62, 1.15][i % 3] };
	}
}

// Did this step of a hero run into p? The run has to be towards it.
const meets = (old, p, dir, r, need, api, h) => {
	const d = distance(old, p);
	return api.edge(old, h, p) < r && (d < 1 || Math.cos(angle(old, p) - dir) >= need);
};

function feet(c, v, old, api) {
	const { room, h } = c, now = room.time, seen = v.feet ??= new Map();
	for (const o of room.heroes.values()) {
		if (o.st !== 0 || o.offline) { seen.delete(o.pid); continue; }
		const was = o === h ? old : seen.get(o.pid);
		seen.set(o.pid, position(o));
		if (!was) continue;
		const d = distance(was, o);
		if (d < .5 || d > 120) continue;
		const dir = angle(was, o), q = v.hat;
		if (q && (q.mode === ON || q.mode === STAND) && now >= (q.ready ?? q.born + SEAT + .1) && meets(was, q, dir, BUTT + (q.e?.r ?? 14), q.mode === STAND ? .3 : .5, api, o)) {
			butt(c, v, dir, o === h && !!v.ride);
			continue;
		}
		const s = v.brood?.find(s => s.mode === ON && !s.fan && meets(was, s, dir, SMALL.touch, .6, api, o));
		if (s) {
			boom(c, s, false);
			roll(c, v, s, dir, false);
			count(h, 'heraldBrood');
		}
	}
}

// One bell on its way through the crowd. True: it has rolled out.
function advance(c, v, q, dt) {
	const { room, h } = c, big = q.big, half = big ? HALF : SMALL.half, id = big ? 'heraldHat' : 'heraldBrood';
	const len = Math.min(q.left, (big ? SPEED : SMALL.speed) * (.55 + .45 * Math.min(1, q.left / 110)) * dt);
	if (!big) {
		// Each small one picks a victim of its own.
		if (!q.goal || q.goal.dead || q.seen.has(q.goal.id)) {
			const taken = new Set([...q.seen, ...v.brood.map(s => s !== q && s.mode === ROLL && s.goal?.id)]);
			q.goal = prey(room, q, q.a, 330, taken) ?? prey(room, q, q.a, 330, q.seen);
		}
	}
	if (q.goal?.dead) q.goal = null;
	if (q.goal) q.want = angle(q, q.goal);
	q.a = turnTo(q.a, q.want, (big ? q.goal ? 17 : 9 : 13) * dt);
	const from = position(q);
	Object.assign(q, point(q, q.a, len));
	q.left -= len;
	const mid = { x: (from.x + q.x) / 2, y: (from.y + q.y) / 2 };
	let hit = false;
	for (const e of near(room, mid, half + len)) {
		if (e.dead || q.seen.has(e.id) || distance(mid, e) > half + e.r + len / 2) continue;
		q.seen.add(e.id);
		if (e.hold && e.hold.h !== h) continue;
		if (wake(c, v, e, q.a)) { hit = true; continue; }
		if (e.hold?.key === BODY) release(e);
		if (e.hold) continue;
		hit = true;
		count(h, big ? 'heraldPins' : 'heraldPinsSmall');
		const side = Math.sin(angle(from, e) - q.a) >= 0 ? 1 : -1;
		room.fx.push(['forgefx', h.pid, 11, round((e.x + q.x) / 2), round((e.y + q.y) / 2), q.pins = (q.pins ?? 0) + 1]);
		if (tumble(c, e, { a: q.a + side * (.5 + .5 * Math.random()), dist: big ? 120 : 70, dmg: c.power * (big ? 1.5 : .8), src: effectSource(c.src, id), down: .7 })) continue;
		strike(c, id, e, big ? 2 : .8);
		if (!big || !wall(e)) continue;
		// A wall of meat: the bell comes back for another butt.
		count(h, 'heraldTennis');
		dismount(c, v);
		q.mode = BACK;
		q.wall = e;
		q.left = FLIGHT;
		return false;
	}
	if (hit && big && !q.goal) q.want = thickest(room, q, q.a, { reach: 260, spread: 1.4, lane: half, skip: q.seen }) ?? q.a;
	return q.left <= 1;
}

function dismount(c, v) {
	const q = v.hat, e = q.e;
	if (!e) return;
	q.e = null;
	release(e);
	if (!e.dead) strike(c, 'heraldHat', e, 2);
	if (!e.dead) lie(c, e, DUCK, 0, .9);
}

// Three small ones fall out of every new big bell and patter after it. Those that still run stay.
function hatch(c, v, p) {
	if (!c.b.heraldBrood) return;
	const now = v.hatched = c.room.time, brood = (v.brood ?? []).filter(s => s.mode === ROLL || distance(s, c.h) < 260);
	for (const s of brood) if (s.mode === ON) s.until = now + SMALL.life;
	for (let i = brood.filter(s => s.mode === ON).length; i < 3; i++) {
		const s = point(p, i * 2.1 + v.course, 30);
		brood.push({ ...s, id: v.chick = ((v.chick ?? 0) + 1) % 900, mode: ON, born: now, until: now + SMALL.life, a: 0, left: 0, big: false });
	}
	v.brood = brood.slice(-6);
}

function family(c, v, dt) {
	const now = c.room.time, { h } = c;
	let place = v.course + (v.side ?? 1) * SMALL.from;
	v.brood = v.brood.filter(s => {
		if (s.fan && now >= s.fan.at) {
			boom(c, s, false);
			roll(c, v, s, s.fan.a, false);
			s.fan = null;
			count(h, 'heraldBrood');
		}
		if (s.mode === ROLL) return !advance(c, v, s, dt);
		if (now >= s.until) {
			c.room.fx.push(['forgefx', h.pid, 14, round(s.x), round(s.y)]);
			return false;
		}
		// An arc behind the hero towards his other shoulder: a turn there meets a small one, a turn here the big one.
		const spot = point(h, place += (v.side ?? 1) * SMALL.step, SMALL.place), d = distance(s, spot);
		const waits = now - v.moved < .1 && distance(h, s) < 150 && Math.cos(angle(h, s) - v.dir) > .5;
		const len = Math.min(Math.max(0, d - 4), Math.max(SMALL.run, 1.6 * h.speed * h.mods.speedMul) * dt);
		if (now > s.born + .3 && !waits && len > 0) Object.assign(s, point(s, angle(s, spot), len));
		return true;
	});
}

export function stepHat(c, v, dt, old, api) {
	const { room } = c, now = room.time;
	feet(c, v, old, api);
	const q = v.hat;
	if (q) {
		if (q.mode === ROLL) {
			if (advance(c, v, q, dt)) {
				dismount(c, v);
				room.fx.push(['forgefx', c.h.pid, 12, round(q.x), round(q.y), 0]);
				v.hat = null;
			}
		} else if (q.mode === BACK) {
			// It lands between the hero and the place where the big one is by then: the next butt goes the same way.
			const e = q.wall, spot = point(c.h, angle(c.h, e), Math.max(72, Math.min(110, distance(c.h, e) * .5))), d = distance(q, spot);
			if (d > .1) Object.assign(q, point(q, angle(q, spot), d * Math.min(1, dt / Math.max(dt, q.left))));
			q.left -= dt;
			if (q.left <= 0) {
				q.mode = STAND;
				q.ready = now + .1;
				q.until = now + LIFE;
				// A long game with one giant brings the little ones back too.
				if (now - v.hatched > 4 && !v.brood?.some(s => s.mode === ON)) hatch(c, v, q);
			}
		} else if (now >= q.until || (q.mode === ON && !q.e)) {
			room.fx.push(['forgefx', c.h.pid, 14, round(q.x), round(q.y)]);
			if (q.e) {
				const e = q.e;
				q.e = null;
				release(e);
				Object.assign(e, clearOfHeroes(room, e, 46));
				if (!e.dead) lie(c, e, DUCK, 0, .5);
			}
			v.hat = null;
		}
	}
	if (v.brood) family(c, v, dt);
}

export function dropHat(v) {
	if (v.hat?.e) release(v.hat.e);
	v.hat = v.brood = null;
}

// [mode, x, y, since, wearer id or 0, wings, direction]
export const hatRow = ({ hat: q }) => (q ? [q.mode, round(q.x), round(q.y), round(q.born * 100), q.e?.id ?? 0, +q.wings, round(q.a * 100)] : 0);
export const broodRow = v => v.brood?.flatMap(s => [s.id, round(s.x), round(s.y), s.mode, round(s.a * 100)]) ?? 0;
