// One stationary orb per caster. Only a main attack can place it. Picking it
// up trades the unattended chain for one aimed strike from the player's hand.
import { angle, distance, point, round } from './smithy-native.js';
import { count, effectSource } from './arsenal-effects.js';

const PICKUP = 54, ARM = 1.6, LIFE = 5.25, INTERVAL = 3.4;

function outside(room, p) {
	const f = room.fin;
	return f && Math.hypot(p.x - f.cx, p.y - f.cy) > f.r - 24;
}

function place(c, v, api) {
	const { h, room, s } = c;
	const around = room.grid.query(h.x, h.y, 300 + room.maxEnemyR, []).filter(e => !e.dead);
	const heading = s.vx || s.vy ? Math.atan2(s.vy, s.vx) : v.bearing;
	// Favour the flank, leaving a clear choice even when running straight.
	let best = null, score = -Infinity;
	for (const offset of [1, -1, 2, -2, 0, 3, -3, 4]) {
		const p = point(h, heading + offset * Math.PI / 4, 172);
		if (outside(room, p)) continue;
		let gap = 120, path = 70;
		for (const e of around) {
			gap = Math.min(gap, distance(p, e) - e.r);
			path = Math.min(path, api.edge(h, p, e) - e.r);
			if (gap < 64 || path < 23) break;
		}
		if (gap < 64 || path < 23) continue;
		const value = gap + .4 * path - 18 * Math.abs(Math.abs(offset) - 1);
		if (value > score) {
			best = p;
			score = value;
		}
	}
	if (!best) {
		v.retry = room.time + .2;
		return;
	}
	v.orb = { ...best, from: room.time, until: room.time + LIFE, ox: round(h.x), oy: round(h.y) };
	v.next = room.time + INTERVAL;
	v.retry = 0;
}

export function fire(c, src, api) {
	if (!c.b.orb || c.kind !== 'main' || !c.room.smithyClock?.forgeLevels) return;
	const v = c.s.evo ??= { finale: !!c.room.fin, next: 0 };
	if (v.orb || v.next > c.room.time || v.retry) return;
	v.bearing = c.a + Math.PI;
	v.seekUntil = c.room.time + 1.7;
	place(c, v, api);
}

// The marker and the discharge share a selector. Skip invulnerable phases.
// A loose chain seeks the nearest live enemy instead of focussing a boss.
function choose(room, p, range, seen = null) {
	let best = null, bestPriority = -1, bestDistance = Infinity;
	for (const e of room.grid.query(p.x, p.y, range, [])) {
		if (e.dead || e.immuneT > room.time || seen?.has(e)) continue;
		const d = distance(p, e);
		if (d > range) continue;
		const priority = seen ? 0 : e.boss ? 2 : e.elite ? 1 : 0;
		if (priority > bestPriority || (priority === bestPriority && d < bestDistance)) {
			best = e;
			bestDistance = d;
			bestPriority = priority;
		}
	}
	return best;
}

function discharge(c, q, api) {
	const { room, h, area, power } = c;
	const start = q.held ? h : q;
	const seen = new Set(), path = [start];
	const src = api.sourceFor(c);
	const damage = power * (q.held ? 2.05 : .42);
	for (let i = 0; i < (q.held ? 1 : 5); i++) {
		const e = q.held ? choose(room, h, c.k.range) : choose(room, path.at(-1), (i ? 145 : 164) * area, seen);
		if (!e || !room.hurtEnemy(e, damage, h, src)) break;
		path.push(e);
		seen.add(e);
	}
	if (!seen.size) return false;
	// One compact event for the whole path, followed by any intervening hits.
	const fx = ['forgefx', h.pid, q.held ? 1 : 2, Number(!!c.b.arc), seen.size];
	for (const p of path) fx.push(round(p.x), round(p.y));
	if (c.b.arc) {
		const terminal = effectSource(c.src, 'arc');
		const width = 10 * area;
		let left = 3;
		for (let i = 1; i < path.length && left; i++) {
			const a = path[i - 1], b = path[i];
			const dx = b.x - a.x, dy = b.y - a.y;
			for (const e of api.nearLine(room, a, b, width)) {
				if (seen.has(e) || e.dead || api.edge(a, b, e) > e.r + width) continue;
				const along = (e.x - a.x) * dx + (e.y - a.y) * dy;
				if (along <= 0 || along >= dx * dx + dy * dy) continue;
				if (!room.hurtEnemy(e, power * .46, h, terminal)) continue;
				seen.add(e);
				fx.push(round(e.x), round(e.y));
				count(h, 'arc');
				if (!--left) break;
			}
		}
	}
	room.fx.push(fx);
	count(h, 'orb');
	count(h, q.held ? 'orbHeld' : 'orbChain');
	return true;
}

export function step(c, dt, old, api) {
	const { h, room, s } = c, v = s.evo;
	if (!v) return;
	if (!c.b.orb || distance(h, old) > 120 || v.finale !== !!room.fin) {
		s.evo = null;
		return;
	}
	const t = room.time;
	if (v.retry && t >= v.retry) {
		if (t <= v.seekUntil) place(c, v, api);
		else v.retry = 0;
	}
	const q = v.orb;
	if (!q) return;
	if (t >= q.until || (!q.held && outside(room, q))) {
		v.orb = null;
		return;
	}
	if (!q.held && distance(h, q) <= PICKUP) {
		q.held = true;
		q.until = t + 4;
		q.poll = 0;
		room.fx.push(['forgefx', h.pid, 3, round(q.x), round(q.y), round(h.x), round(h.y)]);
	}
	if ((!q.held && t - q.from < ARM) || t < q.poll) return;
	if (discharge(c, q, api)) v.orb = null;
	else q.poll = t + .1;
}

// Project the hero onto the pickup edge, not the centre of the ball. A turn
// or an enemy leaving range may change this forecast on the next snapshot.
export function row(h, room) {
	const s = h.arsenalState, q = s?.evo?.orb;
	if (!q || q.until <= room.time || s.evo.finale !== !!room.fin) return null;
	if (q.held) return [1, round(q.until * 100)];
	const p = point(q, angle(q, h), Math.min(PICKUP, distance(h, q)));
	const aim = choose(room, p, s.k.range);
	return [0, round(q.from * 100), round(q.x), round(q.y), q.ox, q.oy, aim?.id ?? 0, round(aim?.r ?? 0)];
}
