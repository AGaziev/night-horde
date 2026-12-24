// #758. The dash pours a reagent through the potions that are still on the ground: they boil,
// and for a while everybody inside the low vapour wades and takes more from the whole party.
// An ordinary pool is gone long before the next dash, so with this card it leaves harmless lees.
import { DASH } from '../public/shared/mobility.js';
import { distance, position, round } from './smithy-native.js';
import { count, effectSource } from './arsenal-effects.js';
import { timedControl } from './support.js';

const LEES = 12, MOST = 12, SAME = .7; // seconds on the ground, how many, how close a new one replaces the old one
const REACH = 60, WIDER = 1.2, SPLASH = .9;
const VAPOUR = 5, SOAK = 1.5, SLOW = .35, HURT = .25, LOOK = .1;
const WAITS = 6, SPENT = .5, LATE = .12;
const LINK = 110, HOP = .15;

export const brewState = () => ({ lees: [], clouds: [], jobs: [], pour: null, lane: null, look: 0, wet: 0 });
export const brewBusy = (m, now) => !!(m.lees.length || m.clouds.length || m.lane || m.wet > now);

const off = (p, a, b) => {
	const dx = b.x - a.x, dy = b.y - a.y, u = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1)));
	return Math.hypot(p.x - a.x - u * dx, p.y - a.y - u * dy);
};

// Every pool of her flasks settles, the small ones too: what is seen on the ground is what boils.
export function settle(c, m, z) {
	const now = c.room.time, q = { ...position(z), r: z.r, end: now + LEES, z };
	m.lees = m.lees.filter(o => distance(o, q) > SAME * Math.max(o.r, q.r) || o.r > q.r * 1.2);
	m.lees.push(q);
	if (m.lees.length > MOST) m.lees.shift();
	const l = m.lane;
	if (!l || l.used || m.pour || off(q, l.from, l.to) > REACH + q.r) return;
	l.used = true;
	l.end = now + SPENT;
	count(c.h, 'reactionLate');
	m.jobs.push({ q, at: now + LATE, cast: l.cast });
}

export function spill(m, h, now) {
	const from = position(h), cast = { seen: new Set() };
	m.pour = { from, until: now + DASH.duration + .1, cast };
	m.lane = { from, to: from, start: now, end: now + WAITS, used: false, cast };
}

function boil(c, m, q, cast, chained) {
	const { room, h } = c, now = room.time;
	if (!m.lees.includes(q)) return;
	m.lees = m.lees.filter(o => o !== q);
	// The fresh pool under it is spent as well: it goes the usual way, with its farewell blast if the hero has one.
	if (q.z.life > 0) q.z.life = Math.min(q.z.life, 1e-3);
	const r = q.r * WIDER;
	m.clouds.push({ x: q.x, y: q.y, r, start: now, end: now + VAPOUR, fired: false });
	room.fx.push(['forgefx', h.pid, 40, round(q.x), round(q.y), round(r), Number(chained)]);
	count(h, chained ? 'alchemistChain' : 'alchemistReaction');
	const src = effectSource(c.src, 'alchemistReaction');
	for (const e of room.grid.query(q.x, q.y, r + room.maxEnemyR, [])) {
		if (e.dead || cast.seen.has(e.id) || distance(q, e) > r + .5 * e.r) continue;
		cast.seen.add(e.id); // one splash for a dash, however many pools a body stands in
		room.hurtEnemy(e, c.power * SPLASH, h, src);
	}
	m.look = 0;
	if (!c.b.alchemistChain) return;
	for (const o of m.lees) {
		if (m.jobs.some(j => j.q === o) || distance(o, q) - o.r - q.r > LINK) continue;
		m.jobs.push({ q: o, at: now + HOP, cast, from: q });
		room.fx.push(['forgefx', h.pid, 41, round(q.x), round(q.y), round(o.x), round(o.y)]);
	}
}

// The mark is the one every weapon already reads. Several clouds never add up.
function soak(room, h, e) {
	const now = room.time;
	if (e.markT <= now || HURT > e.markMul) { e.markMul = HURT; e.markOwner = h; }
	e.markT = Math.max(e.markT, now + SOAK);
	e.acidT = now + SOAK;
	if (!e.boss) timedControl(e, 'drag', SLOW, LOOK + .1, h, now);
}

export function stepBrew(c, m, old) {
	const { room, h } = c, now = room.time, p = m.pour;
	if (m.lees.length && m.lees[0].end <= now) m.lees = m.lees.filter(q => q.end > now);
	if (p) {
		m.lane.to = position(h);
		for (const q of m.lees.slice()) if (off(q, old, h) <= REACH + q.r) {
			if (!m.lane.used) count(h, 'reactionDash');
			m.lane.used = true;
			boil(c, m, q, p.cast, false);
		}
		if (!h.dash || now >= p.until) {
			m.pour = null;
			if (m.lane.used) m.lane.end = now + SPENT;
			if (distance(p.from, h) < 8) m.lane = null; // pressed against a wall
		}
	}
	if (m.jobs.length) {
		const due = m.jobs.filter(j => j.at <= now);
		m.jobs = m.jobs.filter(j => j.at > now);
		for (const j of due) boil(c, m, j.q, j.cast, !!j.from);
	}
	if (m.lane && !m.pour && m.lane.end <= now) m.lane = null;
	if (!m.clouds.length) return;
	m.clouds = m.clouds.filter(q => q.end > now);
	if (now < m.look) return;
	m.look = now + LOOK;
	for (const q of m.clouds) for (const e of room.grid.query(q.x, q.y, q.r + room.maxEnemyR, [])) {
		if (!e.dead && distance(q, e) <= q.r + .5 * e.r) { soak(room, h, e); m.wet = now + SOAK; }
	}
}

// Fire of the oily trace that has come to a cloud bursts it once. The vapour itself stays.
export function kindle(c, m, spots, reach, touch) {
	const { room, h } = c;
	for (const q of m.clouds) {
		if (q.fired || !spots.some(p => distance(p, q) - (p.r || 0) <= q.r + reach)) continue;
		q.fired = true;
		room.fx.push(['forgefx', h.pid, 42, round(q.x), round(q.y), round(q.r)]);
		count(h, 'vapourFire');
		for (const e of room.grid.query(q.x, q.y, q.r + room.maxEnemyR, [])) if (distance(e, q) <= q.r + .5 * e.r) touch(e);
	}
}

// [lees: x, y, r, end; clouds: x, y, r, start, end; the poured lane: from, to, start, end, spent]
export const brewRow = m => [
	m.lees.flatMap(q => [round(q.x), round(q.y), round(q.r), round(q.end * 100)]),
	m.clouds.flatMap(q => [round(q.x), round(q.y), round(q.r), round(q.start * 100), round(q.end * 100)]),
	m.lane ? [round(m.lane.from.x), round(m.lane.from.y), round(m.lane.to.x), round(m.lane.to.y), round(m.lane.start * 100), round(m.lane.end * 100), Number(m.lane.used)] : 0,
];
