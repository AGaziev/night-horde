// #687. Stop: the spear goes into the ground as a maypole and the nearest walkers fly round it on ribbons.
// With the transfer the next stop pulls all of them over, straight through the chase.
import { distance, round } from './smithy-native.js';
import { count } from './arsenal-effects.js';
import { heldBy, releaseAll } from './evo-puppet.js';
import { big, move, near, note, pin, strike, take, tumble, unit, walker } from './evo-spearmaiden-bodies.js';
import * as fence from './evo-spearmaiden-fence.js';

const RIDE = 'spearRibbon', RIBBONS = 8, R = 80, GRAB = 120, KICK = 110, TURN = 3.2, LIFE = 4.5, LONG = 6;
const PULL = .18, HAUL = .45, FAR = 120, LEASH = 520, STRIDE = 48;

const phase = (p, i, now) => p.a + (now - p.born) * TURN + i * Math.PI * 2 / RIBBONS;

function plant(c) {
	const { room, h, s, b } = c;
	let x = h.fx || 1, y = h.fy || 0, best = 300;
	for (const e of near(room, h, 300)) {
		const d = distance(h, e);
		if (e.dead || e.hold || d >= best || d < 1) continue;
		best = d;
		x = (e.x - h.x) / d;
		y = (e.y - h.y) / d;
	}
	// Between her and the nearest one, but never below her: the trunk must not cover the hero.
	const l = Math.hypot(x, y) || 1, Y = Math.min(-8, y / l * 30), side = x / l * 30, old = s.spearPole;
	const X = Y > -18 && Math.abs(side) < 24 ? (side < 0 ? -24 : 24) : side;
	const p = s.spearPole = { x: h.x + X, y: h.y + Y, a: 0, born: room.time, epoch: h.moveEpoch, fin: !!room.fin,
		end: room.time + (b.spearmaidenTransfer ? LONG : LIFE), list: Array(RIBBONS).fill(null), hits: new Map(), haul: 0 };
	count(h, 'spearmaidenMaypole');
	note(c, 30, p.x, p.y);
	if (!old) return;
	const riders = old.list.filter(q => q && !q.e.dead && heldBy(q.e, h, RIDE));
	if (b.spearmaidenTransfer && riders.length && distance(old, h) <= LEASH) {
		fence.unmount(c);
		p.haul = room.time + HAUL;
		p.from = { x: old.x, y: old.y };
		// The order of the ribbons turns into a wedge on the way.
		riders.forEach((q, i) => {
			if (room.time - q.since > 10) return drop(c, old, q);
			p.list[i] = { ...q, at: room.time, x: q.e.x, y: q.e.y, sec: HAUL, lane: (i - (riders.length - 1) / 2) * 12 };
			q.e.hold.until = p.end + 1;
		});
		count(h, 'spearmaidenTransfer');
		note(c, 33, old.x, old.y, round(p.x), round(p.y));
	} else throwAll(c, old);
}

function drop(c, p, q) {
	const u = unit(Math.atan2(q.e.y - p.y, q.e.x - p.x)), to = { x: q.e.x + u.x * 72, y: q.e.y + u.y * 72 };
	if (fence.catchBody(c, q.e)) return;
	tumble(c, q.e, to, { lie: 1, dmg: .5, id: 'spearmaidenMaypole', rest: 1.5 });
	for (const e of near(c.room, to, 30)) {
		if (e.dead || e.hold || !walker(e, c.room.time) || distance(e, to) > 30 + e.r) continue;
		tumble(c, e, { x: e.x + u.x * 40, y: e.y + u.y * 40 }, { lie: .8, dmg: .5, id: 'spearmaidenMaypole' });
	}
}

function throwAll(c, p) {
	fence.unmount(c);
	const riders = p.list.filter(q => q && !q.e.dead && heldBy(q.e, c.h, RIDE));
	note(c, 32, p.x, p.y, riders.length);
	for (const q of riders) drop(c, p, q);
}

function seat(c, p, i, e, led) {
	const { room, h } = c, opts = { ghost: true, data: {} };
	if (!(led ? move : take)(c, e, RIDE, p.end - room.time + 1, opts)) return false;
	p.list[i] = { e, at: room.time, since: room.time, x: e.x, y: e.y, sec: PULL, lane: 0 };
	count(h, 'spearmaidenMaypole');
	return true;
}

// The load of the spear or a flying bundle takes the free ribbons, the rest fall by the pole.
export function catchBodies(c, at, bodies) {
	const p = c.s.spearPole;
	if (!p || p.end <= c.room.time || distance(p, at) > 95) return false;
	const empty = p.list.flatMap((q, i) => q ? [] : [i]);
	if (!empty.length) return false;
	for (const { e } of bodies) {
		if (e.dead) continue;
		if (empty.length && seat(c, p, empty[0], e, true)) empty.shift();
		else tumble(c, e, { x: e.x, y: e.y }, { lie: 1, dmg: .6, id: 'spearmaidenSkewer', rest: 1 });
	}
	c.s.spearBundle = null;
	return true;
}

function turn(c, p) {
	const { room, h } = c, now = room.time;
	for (const [i, q] of p.list.entries()) {
		if (!q) continue;
		if (q.e.dead || !heldBy(q.e, h, RIDE)) { p.list[i] = null; continue; }
		const a = phase(p, i, now), k = Math.min(1, (now - q.at) / q.sec), way = Math.sin(Math.PI * k) * q.lane;
		const X = p.x + Math.cos(a) * R, Y = p.y + Math.sin(a) * R, dx = X - q.x, dy = Y - q.y, l = Math.hypot(dx, dy) || 1;
		q.e.x = q.x + dx * k - dy / l * way;
		q.e.y = q.y + dy * k + dx / l * way;
		pin(room, q.e);
		if (q.sec === HAUL && k < 1) mow(c, p, q.e, dx / l, dy / l);
	}
}

// Heels of the wedge over the chase.
function mow(c, p, e, x, y) {
	const { room } = c;
	for (const o of near(room, e, 26)) {
		if (o.dead || o.hold || distance(o, e) > 26 + o.r || (p.hits.get(o) ?? 0) > room.time) continue;
		if (big(o)) {
			p.hits.set(o, room.time + 1);
			strike(c, o, .7, 'spearmaidenTransfer');
			note(c, 31, o.x, o.y);
		} else if (walker(o, room.time)) {
			const side = Math.sign((o.y - e.y) * x - (o.x - e.x) * y) || 1;
			note(c, 31, o.x, o.y);
			tumble(c, o, { x: o.x - y * side * 45 + x * 18, y: o.y + x * side * 45 + y * 18 }, { lie: .9, dmg: .6, id: 'spearmaidenTransfer' });
		}
	}
}

function kick(c, p) {
	const { room } = c, now = room.time, full = p.list.every(Boolean);
	const list = near(room, p, GRAB).filter(e => !e.dead && (!e.hold || e.pikeUntil > now)).sort((a, b) => distance(a, p) - distance(b, p));
	let said = 0;
	for (const e of list) {
		const d = distance(e, p);
		if (big(e)) {
			if (d - e.r > KICK || (p.hits.get(e) ?? 0) > now) continue;
			p.hits.set(e, now + .6);
			strike(c, e, e.boss ? .4 : .3, 'spearmaidenMaypole');
			note(c, 31, e.x + (p.x - e.x) / d * e.r, e.y + (p.y - e.y) / d * e.r);
			continue;
		}
		if (d > GRAB || !walker(e, now) && !e.hold) continue;
		if (!full && now > p.haul) {
			// The ribbon passing closest takes the body, so nobody is dragged through the middle.
			const a = Math.atan2(e.y - p.y, e.x - p.x);
			let best = -1, turn = 9;
			for (let i = 0; i < RIBBONS; i++) {
				const off = Math.abs(Math.atan2(Math.sin(phase(p, i, now) - a), Math.cos(phase(p, i, now) - a)));
				if (!p.list[i] && off < turn) { best = i; turn = off; }
			}
			if (best >= 0 && seat(c, p, best, e)) continue;
		}
		if (e.hold || d > KICK || (p.hits.get(e) ?? 0) > now) continue;
		p.hits.set(e, now + .6);
		const u = d > 1 ? { x: (e.x - p.x) / d, y: (e.y - p.y) / d } : unit(e.id);
		if (said++ < 3) note(c, 31, e.x, e.y);
		count(c.h, 'spearmaidenMaypole');
		tumble(c, e, { x: p.x + u.x * 152, y: p.y + u.y * 152 }, { lie: .5, dmg: .3, id: 'spearmaidenMaypole' });
	}
}

export function step(c, dt, old, stopped) {
	const { room, h, s } = c, len = distance(old, h);
	let p = s.spearPole;
	if (len > 120 || p && p.fin !== !!room.fin) { if (p) releaseAll(h, 'spearRibbon'); s.spearPole = null; s.spearWalk = STRIDE; if (len > 120) return; p = null; }
	s.spearWalk = Math.min(999, (s.spearWalk ?? STRIDE) + len);
	if (stopped && s.spearWalk >= STRIDE && !(p && distance(p, h) < FAR)) {
		s.spearWalk = 0;
		plant(c);
		p = s.spearPole;
	}
	if (!p) return;
	if (room.time >= p.end) { throwAll(c, p); s.spearPole = null; return; }
	turn(c, p);
	kick(c, p);
	fence.mountOn(c, p);
	if (room.time > p.haul) {
		const i = p.list.indexOf(null), e = i >= 0 && fence.lend(c, p);
		if (e) seat(c, p, i, e, true);
	}
}

// [x, y, born, end, hauled until, the eight ribbons: a body or 0]
export function row(s, room) {
	const p = s.spearPole;
	if (!p || p.end <= room.time) return 0;
	return [round(p.x), round(p.y), round(p.born * 100), round(p.end * 100), round(p.haul * 100), ...p.list.map(q => q && !q.e.dead ? q.e.id : 0)];
}
