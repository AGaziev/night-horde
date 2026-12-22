// #685. Oil is one continuous trace. Each ignition takes that trace out
// of circulation and travels outward along its actual bends in both directions.
import { movingCircleImpact } from '../public/shared/combat-geometry.js';
import { distance, round } from './smithy-native.js';
import { effectSource, count, usable } from './arsenal-effects.js';

const SPACING = 24, LIFETIME = 3.8, RADIUS = 20, DELAY = .05;
const DURATION = .55, WALL = 1.65;
const pack = line => line.flatMap(p => [round(p.x), round(p.y)]);

function trim(line, now) {
	while (line.length && now - line[0].born >= LIFETIME) line.shift();
}

export function lay(c, m, old) {
	const { h, room } = c, line = m.trace;
	trim(line, room.time);
	const d = distance(h, old);
	if (d < .01) return;
	// Follow every accepted leg, including a real dash. Sample at constant
	// travel distance, even if several points fall within the same tick.
	const dx = (h.x - old.x) / d, dy = (h.y - old.y) / d;
	for (let s = SPACING - m.progress; s <= d; s += SPACING) {
		line.push({ x: old.x + dx * s, y: old.y + dy * s, born: room.time });
	}
	m.progress = (m.progress + d) % SPACING;
	if (line.length > 32) line.splice(0, line.length - 32);
}

export function ignite(c, m, spot, radius) {
	const { b, room, h } = c, line = m.trace;
	if (!b.fuel) return;
	// A flask can land just before this frame's walking update.
	trim(line, room.time);
	if (line.length < 2) return;
	let origin = -1, near = radius + RADIUS;
	for (let i = 0; i < line.length; i++) {
		const d = distance(spot, line[i]);
		if (d <= near) { origin = i; near = d; }
	}
	if (origin < 0) return;
	const duration = b.firewall ? WALL : DURATION;
	const points = line.map((p, i) => {
		const start = room.time + DELAY * Math.abs(i - origin);
		return { x: p.x, y: p.y, start, end: start + duration };
	});
	const end = Math.max(points[0].end, points.at(-1).end);
	m.burns.push({
		end, points, wall: !!b.firewall, src: effectSource(c.src, 'fuel'), seen: new Set(),
		damage: c.power * .85, row: [round(room.time * 100), origin, round(duration * 100), ...pack(points)],
	});
	m.trace = [];
	m.progress = 0;
	count(h, 'fuel');
}

export function burn(c, m) {
	const { h, room } = c, now = room.time;
	if (!m.burns.length) return;
	m.burns = m.burns.filter(q => q.end > now);
	for (const q of m.burns) for (const p of q.points) {
		if (now < p.start || now >= p.end) continue;
		for (const e of room.grid.query(p.x, p.y, RADIUS + room.maxEnemyR, [])) {
			if (e.dead || q.seen.has(e.id) || distance(p, e) > RADIUS + .5 * e.r) continue;
			q.seen.add(e.id);
			room.hurtEnemy(e, q.damage, h, q.src);
		}
	}
}

// Return a real collision on the same timeline as projectile contacts. Clip to
// the common part of the shot's motion and this particular flame's lifetime.
// The source must still be alive when the impact is resolved.
export function wallImpact(room, shot, radius, start, step, ox, oy) {
	if (shot.pct || shot.outpost || shot.caravan ||
		(shot.from !== 'spitter:shot' && shot.from !== 'sniper:shot')) return null;
	let best = null;
	for (const h of room.heroes.values()) {
		if (!h.arsenal?.firewall || !usable(room, h)) continue;
		const m = h.arsenalState?.evo;
		if (!m || m.finale !== room.fin) continue;
		for (const wave of m.burns) {
			if (!wave.wall) continue;
			for (const p of wave.points) {
				const a = Math.max(start, p.start), b = Math.min(start + step, p.end);
				if (a > b || a >= p.end || (best && a >= best.at)) continue;
				const x = ox + shot.vx * (a - start), y = oy + shot.vy * (a - start);
				const t = movingCircleImpact(x, y, x + shot.vx * (b - a), y + shot.vy * (b - a),
					p.x, p.y, p.x, p.y, radius + RADIUS);
				if (t === null) continue;
				const at = a + t * (b - a);
				if (at < p.end && (!best || at < best.at)) best = { s: shot, h, at, id: shot.id, kind: -1 };
			}
		}
	}
	return best;
}

export function fuelRow(m) {
	return [pack(m.trace), m.burns.map(q => q.row)];
}
