// #685. One travelling drop, one stored charge. Secondary cauldrons, spring
// shots and echoes still leave their ordinary pools without copying the dose.
import { distance, position, round } from './smithy-native.js';
import { count, effectSource, usable } from './arsenal-effects.js';
import { lay, ignite, burn, fuelRow } from './evo-fuel.js';

const RISE = .46, LIFE = 4.1, SPEED = 131, PICKUP = 42, TRAVEL = 190;
const CREST = .35, GOLD = 1.5;

function state(c) {
	return c.s.evo ??= { finale: c.room.fin, drop: null, charge: null, waves: [], trace: [], progress: 0, burns: [] };
}

export function pour(c, small) {
	if (small || c.kind !== 'main' || !(c.b.quicksilver || c.b.fuel)) return null;
	const m = state(c);
	const charge = m.charge;
	m.charge = null;
	return { brew: m, charge };
}

export function land(c, dose, pool, damage) {
	const { h, room, s, b, src, area } = c;
	if (!dose || s !== h.arsenalState || s.evo !== dose.brew || dose.brew.finale !== room.fin || !usable(room, h)) return;
	const { brew: m, charge } = dose, now = room.time;
	ignite(c, m, pool, pool.r);
	if (!b.quicksilver) return;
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

function roll(c, m, q, dt) {
	const { room, h } = c, now = room.time;
	if (now < q.ready) { q.prior = position(h); return; }
	if (now >= q.end) { m.drop = null; return; }
	const d = distance(q, h) || 1, step = Math.min(d, SPEED * dt);
	const next = { x: q.x + (h.x - q.x) * step / d, y: q.y + (h.y - q.y) * step / d };
	const caught = meets(q.prior, h, q, next);
	q.prior = position(h);
	q.x = next.x;
	q.y = next.y;
	q.travel += step;
	const growth = Math.min(1, q.travel / TRAVEL);
	q.radius = q.fullSize * (.74 + .26 * growth);
	ignite(c, m, q, q.radius);
	for (const e of room.grid.query(q.x, q.y, q.radius + room.maxEnemyR, [])) {
		if (e.dead || distance(q, e) > q.radius + .5 * e.r || q.hits.get(e.id) > now + 1e-8) continue;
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
	ignite(c, m, w, w.r);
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
	if (!b.quicksilver && !b.fuel) return;
	const m = state(c);
	if (m.finale !== room.fin || distance(old, h) > 120) {
		s.evo = null;
		return;
	}
	if (b.fuel) lay(c, m, old);
	if (m.drop) roll(c, m, m.drop, dt);
	for (const w of m.waves) if (w.r < w.max) ripple(c, m, w);
	if (m.waves.length) m.waves = m.waves.filter(w => room.time - w.start < CREST + .19);
	burn(c, m);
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
