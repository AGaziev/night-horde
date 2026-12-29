// #758 «Стекло» and «Вдребезги». While the hero stands, a flask ripens in the hand. The first step throws it
// into the thickest part of the chase: ordinary bodies turn into glass, and any blow breaks one into shards.
// Glass is a state of the enemy, like the gold, so nobody takes a place of those who are led (evoHeld).
import { distance, position, round } from './smithy-native.js';
import { castLamp, count, effectSource, usable } from './arsenal-effects.js';
import { loose } from './evo-puppet.js';

const STAGES = [.5, 1.1, 1.8], WIDE = [72, 100, 132]; // seconds on the spot and the radius they give
const SEE = 400, FLY = .38, KEEP = 3; // a ripe flask waits that long for somebody to throw it at
const MOST = 24, STAY = 4, FIRM = .8; // bodies from one flask, how long they stand, how long nothing breaks them
const SELF = 6, SHARD = .8, REACH = 78, CUTS = 4, HOP = .08, TOUGH = 2.2;
const DEEP = 3, EXTRA = 16, RIPE = .55; // the development: generations, new bodies for one flask, when they ring

export const glassState = () => ({ from: 0, ready: null, flight: null, bodies: new Set() });
export const glassBusy = m => !!(m.from || m.ready || m.flight);
const level = t => STAGES.filter(s => t >= s - 1e-6).length;

function glaze(room, h, m, e, chain, gen, ring = 0) {
	const now = room.time;
	e.glassUntil = now + STAY;
	e.glass = { h, own: m, chain, gen, at: now, ring, owed: [] };
	e.windT = 0;
	if (e.fuseT > 0) e.fuseT = 0;
	room.stun(e, STAY);
	e.glass.stun = e.stunT;
	m.bodies.add(e);
	(room.glass ??= new Set()).add(e);
	count(h, gen ? 'alchemistShatter' : 'glazed');
}

// Room.hurtEnemy asks first: true — the fresh glass takes the blow and will ring as soon as it is firm.
// What it took comes back at that moment, so nobody in the squad loses a blow to it.
export function blow(room, e, dmg, h, src) {
	const q = e.glass, now = room.time;
	q.ring ||= Math.max(now, q.at + FIRM);
	if (now >= q.at + FIRM - 1e-6) return false;
	q.owed.push([dmg, h, room.weaponSource(h, src)]);
	return true;
}

function clear(room, e) {
	const q = e.glass, now = room.time;
	q.own.bodies.delete(e);
	room.glass.delete(e);
	e.glass = null;
	e.glassUntil = 0;
	if (e.stunT === q.stun) e.stunT = Math.min(q.stun, now + .15); // somebody else's stun stays as it was
}

function settle(room, e, owed) {
	for (const hit of owed) {
		if (e.dead) break;
		room.hurtEnemy(e, ...hit);
	}
}

// Сначала снимаем стекло, чтобы отложенный удар не попал обратно в очередь.
export function loosen(room) {
	for (const e of room.glass ?? []) {
		const { h, own, owed } = e.glass;
		if (h.arsenalState?.evo?.flask === own && usable(room, h)) continue;
		clear(room, e);
		if (room.state === 'play') settle(room, e, owed);
	}
}

function target({ room, h }, r) {
	const near = room.grid.query(h.x, h.y, SEE, []).filter(e => !e.dead && !e.outpost && !e.caravan && distance(h, e) < SEE)
		.sort((a, b) => distance(h, a) - distance(h, b)).slice(0, 60);
	let best = null, top = 0;
	for (const e of near.slice(0, 24)) {
		let n = e.boss ? 3 : 0;
		for (const o of near) n += distance(o, e) < r && (loose(o, room.time) ? 1 : .3);
		if (n > top) { top = n; best = e; }
	}
	return best;
}

function smash(c, m, q) {
	const { room, h } = c, now = room.time, r = WIDE[q.level - 1] * c.area, src = effectSource(c.src, 'alchemistGlass');
	const chain = { lamp:c.lamp, extra: 0 };
	room.fx.push(['forgefx', h.pid, 40, round(q.to.x), round(q.to.y), round(r), q.level]);
	count(h, 'alchemistGlass');
	let n = 0;
	const hit = room.grid.query(q.to.x, q.to.y, r + room.maxEnemyR, []).filter(e => !e.dead && distance(q.to, e) <= r + .5 * e.r);
	for (const e of hit.sort((a, b) => distance(q.to, a) - distance(q.to, b))) {
		if (loose(e, now) && !e.hold) {
			if (n < MOST) { n++; glaze(room, h, m, e, chain, 0); }
			continue;
		}
		if (e.hold || e.glassUntil > now) continue;
		// The big ones only crack: they keep walking and biting, and look so.
		room.fx.push(['forgefx', h.pid, 42, round(e.x), round(e.y), round(e.r), e.id]);
		room.hurtEnemy(e, c.power * TOUGH, h, src);
	}
}

function burst(c, m, e) {
	c = castLamp(c, e.glass.chain.lamp);
	const { room, h } = c, now = room.time, { gen } = e.glass, src = effectSource(c.src, 'alchemistGlass'), at = position(e);
	const { owed, chain, fallAt } = e.glass;
	clear(room, e);
	const shards = ['forgefx', h.pid, 41, round(at.x), round(at.y), round(e.r), gen];
	if (fallAt !== undefined) shards.push(fallAt);
	room.fx.push(shards);
	count(h, 'rung');
	if (!e.dead) room.hurtEnemy(e, c.power * SELF, h, src);
	settle(room, e, owed);
	let cuts = 0;
	const near = room.grid.query(at.x, at.y, REACH + room.maxEnemyR, []).filter(o => o !== e && !o.dead && distance(at, o) <= REACH + .5 * o.r);
	for (const o of near.sort((a, b) => distance(at, a) - distance(at, b))) {
		if (o.glassUntil > now) { if (o.glass) o.glass.ring ||= Math.max(now + HOP, o.glass.at + FIRM); continue; }
		if (cuts++ >= CUTS) continue;
		room.hurtEnemy(o, c.power * SHARD, h, src);
		if (c.b.alchemistShatter && !o.dead && !o.hold && gen < DEEP && chain.extra < EXTRA && loose(o, now)) {
			chain.extra++;
			glaze(room, h, m, o, chain, gen + 1, now + RIPE);
		}
	}
}

export function stepGlass(c, m) {
	const { room, h, s } = c, now = room.time, stands = s.still >= .1 && !h.dash && !h.dashPath;
	if (stands && !m.ready && !m.flight) m.from ||= Math.max(.01, now - s.still);
	else if (m.from) {
		const n = level(now - m.from);
		m.from = 0;
		if (n) m.ready = { level: n, until: now + KEEP };
	}
	if (m.ready && !stands) {
		const e = target(c, WIDE[m.ready.level - 1] * c.area);
		if (e) {
			m.flight = { lamp:c.lamp, from: position(h), to: position(e), start: now, at: now + FLY, level: m.ready.level };
			m.ready = null;
		} else if (now >= m.ready.until) m.ready = null;
	}
	if (m.flight && now >= m.flight.at) { const q = m.flight; m.flight = null; smash(castLamp(c,q.lamp), m, q); }
	for (const e of [...m.bodies]) {
		if (e.dead || e.glass.ring && now >= e.glass.ring) burst(c, m, e);
		else if (now >= e.glassUntil) clear(room, e);
	}
}

// [the flask in the hand: since, level, 0 while it ripens or the end of the wait; the flight: from, to, start, end, level]
export const glassRow = m => [
	m.from ? [round(m.from * 100), 0, 0] : m.ready ? [0, m.ready.level, round(m.ready.until * 100)] : 0,
	m.flight ? [...[m.flight.from.x, m.flight.from.y, m.flight.to.x, m.flight.to.y, m.flight.start * 100, m.flight.at * 100].map(round), m.flight.level] : 0,
];
