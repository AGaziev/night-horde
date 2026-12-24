import { PLAYER_RADIUS, FINALE } from '../public/shared/content.js';
import { TIDES, WAKE, tideRadius } from '../public/shared/lord-tide.js';
import { dashTrajectory, hasActualDash } from './mobility.js';

export function launchTide(room, lord, kind, alive) {
	const def = FINALE.atk[kind], duration = def.warn + TIDES[kind].travel;
	const { x, y } = lord;
	const wave = { kind, x, y, born: room.time, end: room.time + duration, spent: new Set() };
	room.fin.wave = wave;
	room.finFx(kind === 'ebb' ? ['warn', x, y, def.r, duration] : ['lring', x, y, def.r0, def.r1, duration], kind);
	room.waltzStrike(kind, alive);
	wave.exposed = alive.filter(h => {
		const d = Math.hypot(h.x - x, h.y - y);
		return kind === 'ebb' ? d < def.r + PLAYER_RADIUS : d > def.r0 - PLAYER_RADIUS && d < def.r1 + PLAYER_RADIUS;
	});
	return wave.end;
}

// Split a linear hero segment wherever |p + v*t| = r + dr*t. Test open
// intervals so a tangent or a negative inner radius cannot cause a hit.
function crossings(cuts, x, y, dx, dy, r, dr) {
	const a = dx * dx + dy * dy - dr * dr;
	const b = 2 * (x * dx + y * dy - r * dr);
	const c = x * x + y * y - r * r;
	const disc = b * b - 4 * a * c;
	if (disc < 0) return;
	const q = -.5 * (b + (b < 0 ? -1 : 1) * Math.sqrt(disc));
	for (const t of [q / a, c / q]) if (t > 0 && t < 1) cuts.push(t);
}

export function waveContact(wave, hero, now, dt) {
	const { x, y, kind, born, end } = wave;
	const start = now - dt, from = Math.max(start, born + FINALE.atk[kind].warn), to = Math.min(now, end);
	if (to < from - 1e-9) return null;
	const dash = hasActualDash(hero) && dashTrajectory(hero, dt);
	const prev = hero.hostilePos ?? hero;
	const pos = t => dash ? dash.heroAt(t - start) :
		[prev.x + (hero.x - prev.x) * (t - start) / dt, prev.y + (hero.y - prev.y) * (t - start) / dt];
	const stop = start + (dash ? dash.stop : 0);
	const times = stop > from && stop < to ? [from, stop, to] : [from, to];
	const inner = PLAYER_RADIUS + (kind === 'ebb' ? WAKE : 0);
	const outer = PLAYER_RADIUS + (kind === 'flood' ? WAKE : 0);
	for (let i = 1; i < times.length; i++) {
		const a = times[i - 1], b = times[i];
		const [ax, ay] = pos(a), [bx, by] = pos(b);
		const px = ax - x, py = ay - y, dx = bx - ax, dy = by - ay;
		const r = tideRadius(kind, a - born), dr = tideRadius(kind, b - born) - r;
		const cuts = [0, 1];
		crossings(cuts, px, py, dx, dy, r - inner, dr);
		crossings(cuts, px, py, dx, dy, r + outer, dr);
		// The wake is clipped to the starting radius while it forms.
		const limit = TIDES[kind].start;
		const boundary = kind === 'ebb' ? limit - PLAYER_RADIUS : limit + PLAYER_RADIUS;
		if (kind === 'flood') crossings(cuts, px, py, dx, dy, boundary, 0);
		cuts.sort((u, v) => u - v);
		for (let j = 1; j < cuts.length; j++) {
			const k = (cuts[j - 1] + cuts[j]) / 2;
			const d = Math.hypot(px + dx * k, py + dy * k), front = r + dr * k;
			if (d > front - inner && d < front + outer && (kind === 'ebb' || d < boundary)) {
				const t = cuts[j - 1];
				return { at: a + (b - a) * t, x: ax + dx * t, y: ay + dy * t };
			}
		}
	}
	return null;
}
