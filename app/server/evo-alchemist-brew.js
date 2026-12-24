// #758. The dash is an escape. It spills a reagent that runs back over the ground to the potions behind
// the hero: they boil, and for a while the chase in the low vapour wades and takes more from the whole party.
// An ordinary pool is gone long before the next dash, so with this card it leaves harmless lees.
import { DASH } from '../public/shared/mobility.js';
import { distance, position, round } from './smithy-native.js';
import { count, effectSource } from './arsenal-effects.js';
import { timedControl } from './support.js';

const LEES = 12, MOST = 12, SAME = .7; // seconds on the ground, how many, how close a new one replaces the old one
const FAR = 320, STREAMS = 2, PACE = 700; // how far back it runs, to how many pools, px/s
const BESIDE = 40, WIDER = 1.2, SPLASH = .9;
const VAPOUR = 5, SOAK = 1.5, SLOW = .35, HURT = .25, LOOK = .1;
const DRIES = .6;
const LINK = 110, HOP = .15;

export const brewState = () => ({ lees: [], clouds: [], jobs: [], pour: null, streams: [], look: 0, wet: 0 });
export const brewBusy = (m, now) => !!(m.lees.length || m.clouds.length || m.streams.length || m.wet > now);

const off = (p, a, b) => {
	const dx = b.x - a.x, dy = b.y - a.y, u = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1)));
	return Math.hypot(p.x - a.x - u * dx, p.y - a.y - u * dy);
};

// Every pool of her flasks settles, the small ones too: what is seen on the ground is what boils.
export function settle(c, m, z) {
	const now = c.room.time, q = { ...position(z), r: z.r, end: now + LEES, z };
	const kept = o => distance(o, q) > SAME * Math.max(o.r, q.r) || o.r > q.r * 1.2;
	// A stream already on its way boils the pool that has taken the place of its own.
	for (const j of m.jobs) if (!kept(j.q)) j.q = q;
	m.lees = m.lees.filter(kept);
	m.lees.push(q);
	if (m.lees.length > MOST) m.lees.shift();
}

// Nothing has to be hit: any dash counts. Pools with somebody inside go first, then the nearest ones.
// Behind means behind the start of the dash; a pool the hero jumps through is good too.
export function spill(c, m) {
	const { room, h } = c, now = room.time, from = position(h), d = h.dash;
	const to = { x: from.x + d.x * DASH.distance, y: from.y + d.y * DASH.distance }, found = [];
	for (const q of m.lees) {
		const far = distance(q, from);
		if (far - q.r > FAR || (q.x - from.x) * d.x + (q.y - from.y) * d.y > q.r && off(q, from, to) > q.r + BESIDE) continue;
		const r = q.r * WIDER;
		const full = room.grid.query(q.x, q.y, r + room.maxEnemyR, []).some(e => !e.dead && distance(q, e) <= r + .5 * e.r);
		found.push({ q, far, rank: far + (full ? 0 : 1e4) });
	}
	if (!found.length) return;
	count(h, 'reactionDash');
	const cast = { seen: new Set() };
	for (const { q, far } of found.sort((a, b) => a.rank - b.rank).slice(0, STREAMS)) {
		const at = now + .06 + far / PACE;
		m.jobs.push({ q, at, cast });
		m.streams.push({ from, to: position(q), start: now, at, end: at + DRIES });
	}
	m.pour = { from, to: from, start: now, end: now + DASH.duration + DRIES };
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

export function stepBrew(c, m) {
	const { room, h } = c, now = room.time;
	if (m.lees.length && m.lees[0].end <= now) m.lees = m.lees.filter(q => q.end > now);
	if (m.streams.length) m.streams = m.streams.filter(q => q.end > now);
	if (m.pour) {
		if (now <= m.pour.start + DASH.duration + .05) m.pour.to = position(h);
		if (now >= m.pour.end) m.pour = null;
	}
	if (m.jobs.length) {
		const due = m.jobs.filter(j => j.at <= now);
		m.jobs = m.jobs.filter(j => j.at > now);
		for (const j of due) boil(c, m, j.q, j.cast, !!j.from);
	}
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

const line = q => [q.from.x, q.from.y, q.to.x, q.to.y].map(round);
// [lees: x, y, r, end; clouds: x, y, r, start, end; the poured dash: from, to, start, end; streams: from, to, start, arrival, end]
export const brewRow = m => [
	m.lees.flatMap(q => [round(q.x), round(q.y), round(q.r), round(q.end * 100)]),
	m.clouds.flatMap(q => [round(q.x), round(q.y), round(q.r), round(q.start * 100), round(q.end * 100)]),
	m.pour ? [...line(m.pour), round(m.pour.start * 100), round(m.pour.end * 100)] : 0,
	m.streams.flatMap(q => [...line(q), round(q.start * 100), round(q.at * 100), round(q.end * 100)]),
];
