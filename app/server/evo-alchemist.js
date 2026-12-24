// #685. One travelling drop, one stored charge. Secondary cauldrons, spring
// shots and echoes still leave their ordinary pools without copying the dose.
// #687, #758. The oil lives in evo-fuel.js, the boiling pools in evo-alchemist-brew.js.
import { distance, position, round } from './smithy-native.js';
import { count, effectSource, usable } from './arsenal-effects.js';
import { dropFuel, flint, fuelExtra, fuelRow, fuelState, stepFuel } from './evo-fuel.js';
import { brewBusy, brewRow, brewState, settle, spill, stepBrew } from './evo-alchemist-brew.js';

const RISE = .46, LIFE = 4.1, SPEED = 131, PICKUP = 42, TRAVEL = 190;
const CREST = .35, GOLD = 1.5;

function state(c) {
	return c.s.evo ??= { finale: c.room.fin, drop: null, charge: null, waves: [], ...fuelState(), brew: brewState() };
}

export function pour(c, small) {
	if (small || c.kind !== 'main' || !c.b.quicksilver) return null;
	const m = state(c);
	const charge = m.charge;
	m.charge = null;
	return { brew: m, charge };
}

export function land(c, dose, pool, damage) {
	const { h, room, s, b, src, area } = c;
	if (b.alchemistReaction && s === h.arsenalState && usable(room, h) && (!s.evo || s.evo.finale === room.fin)) settle(c, state(c).brew, pool);
	if (!dose || s !== h.arsenalState || s.evo !== dose.brew || dose.brew.finale !== room.fin || !usable(room, h)) return;
	const { brew: m, charge } = dose, now = room.time;
	if (charge) {
		m.waves.push({
			...position(pool), start: now, gold: charge.gold, max: (70 + 40 * charge.growth) * area, r: 0,
			seen: new Set(), power: damage * .85, src: effectSource(src, 'mercurySplash'),
		});
		count(h, 'wave');
		return;
	}
	if (m.drop || m.charge) return;
	m.drop = {
		...position(pool), ready: now + RISE, end: now + RISE + LIFE, prior: position(h),
		fullSize: 40 * area, radius: 29.6 * area, travel: 0, hits: new Map(),
		power: damage * .49, src: effectSource(src, 'mercury'),
	};
	count(h, 'quicksilver');
}

// Closest approach in the moving hero's frame, not two endpoint distances.
function meets(old, h, q, next) {
	const x = old.x - q.x, y = old.y - q.y, dx = h.x - next.x - x, dy = h.y - next.y - y;
	const t = Math.max(0, Math.min(1, -(x * dx + y * dy) / (dx * dx + dy * dy || 1)));
	return (x + t * dx) ** 2 + (y + t * dy) ** 2 <= PICKUP ** 2;
}

const path = (p, a, b) => {
	const dx = b.x - a.x, dy = b.y - a.y, u = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1)));
	return Math.hypot(p.x - a.x - u * dx, p.y - a.y - u * dy);
};

function roll(c, m, q, dt) {
	const { room, h } = c, now = room.time;
	if (now < q.ready) { q.prior = position(h); return; }
	if (now >= q.end) { m.drop = null; return; }
	const d = distance(q, h) || 1, step = Math.min(d, SPEED * dt);
	const next = { x: q.x + (h.x - q.x) * step / d, y: q.y + (h.y - q.y) * step / d };
	const caught = meets(q.prior, h, q, next);
	const from = position(q);
	q.prior = position(h);
	q.x = next.x;
	q.y = next.y;
	q.travel += step;
	const growth = Math.min(1, q.travel / TRAVEL);
	q.radius = q.fullSize * (.74 + .26 * growth);
	// #758. Whoever the drop touches on its way is hurt: a whole body against its whole drawn size.
	for (const e of room.grid.query(q.x, q.y, q.radius + step + room.maxEnemyR, [])) {
		if (e.dead || path(e, from, q) > q.radius + e.r || q.hits.get(e.id) > now + 1e-8) continue;
		q.hits.set(e.id, now + .4);
		room.hurtEnemy(e, q.power, h, q.src);
	}
	if (!caught) return;
	m.drop = null;
	m.charge = { growth, gold: !!c.b.gild };
	room.fx.push(['forgefx', h.pid, 1, round(q.x), round(q.y)]);
	count(h, 'caught');
}

function ripple(c, m, w) {
	const { room, h } = c, now = room.time;
	const last = w.r;
	w.r = w.max * Math.min(1, Math.max(0, (now - w.start) / CREST));
	for (const e of room.grid.query(w.x, w.y, w.r + room.maxEnemyR, [])) {
		if (e.dead || w.seen.has(e.id)) continue;
		const d = distance(w, e);
		if (d > w.r + .5 * e.r || d < last - .5 * e.r) continue;
		w.seen.add(e.id);
		const hit = room.hurtEnemy(e, w.power, h, w.src);
		if (!(hit > 0) || !w.gold || e.dead || e.boss || e.elite || e.champion || e.def.special ||
			e.ai || e.def.body || e.outpost || e.caravan || e.bk || e.chain) continue;
		// Gold is not a freeze or an ice statue. It grants no immunity to the
		// players: projectiles and contacts with other enemies still work.
		if (!room.stun(e, GOLD)) continue;
		if (!(e.goldUntil > now)) e.goldFrom = now;
		e.goldUntil = now + GOLD;
		count(h, 'gild');
	}
}

export function step(c, dt, old) {
	const { room, h, s, b } = c;
	if (!b.quicksilver && !b.fuel && !b.alchemistReaction) return;
	const m = state(c);
	if (m.finale !== room.fin || distance(old, h) > 120) {
		dropFuel(h);
		s.evo = null;
		return;
	}
	if (m.drop) roll(c, m, m.drop, dt);
	for (const w of m.waves) if (w.r < w.max) ripple(c, m, w);
	if (m.waves.length) m.waves = m.waves.filter(w => room.time - w.start < CREST + .19);
	if (b.alchemistReaction) stepBrew(c, m.brew);
	if (b.fuel) stepFuel(c, m, old);
}

export function dash(room, h) {
	const b = h.arsenal, m = h.arsenalState?.evo;
	if (!m) return;
	if (b.fuel) flint(m, h);
	if (b.alchemistReaction) spill({ room, h }, m.brew);
}

// Potions fly at the free crowd. A body led by a move is the last target, the flask is never silent.
const DENSE = 104;
export function aim(c, p, kind, range) {
	const { room, h } = c;
	if (!h.evoHeld?.size) return undefined;
	const free = room.grid.query(p.x, p.y, range, []).filter(e => !e.dead && !e.hold && distance(p, e) < range);
	if (!free.length) return undefined;
	const near = free.sort((a, b) => distance(p, a) - distance(p, b)).slice(0, 12);
	const crowd = e => free.reduce((n, o) => n + (distance(o, e) < DENSE), 0);
	return near.reduce((best, e) => { const n = crowd(e); return n > best.n ? { e, n } : best; }, { e: null, n: 0 }).e;
}

export function row(h) {
	const m = h.arsenalState?.evo;
	if (!m) return null;
	const q = m.drop, charge = m.charge;
	if (!q && !charge && !m.waves.length && !m.trace.length && !m.burns.length) return null;
	return [
		q ? [round(q.x), round(q.y), round(q.ready * 100), round(q.radius), round(q.end * 100)] : 0,
		charge ? charge.gold ? 2 : 1 : 0,
		m.waves.map(w => [round(w.x), round(w.y), round(w.start * 100), round(w.max), Number(w.gold)]),
		...fuelRow(m),
	];
}

// [lizard, burning bodies, oily paws, lees, clouds, poured dash, streams to the pools]
export function extraRow(h, room) {
	const m = h.arsenalState?.evo, now = room.time;
	if (!m || !(m.lizard || m.hot.length || m.oily.size || brewBusy(m.brew, now))) return null;
	return [...fuelExtra(m, now), ...brewRow(m.brew)];
}
