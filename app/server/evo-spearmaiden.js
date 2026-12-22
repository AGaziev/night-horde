// #685. The two launch points follow the accepted path, not the current facing.
// Only a main throw can launch them. Flight and pickups die with this arsenal.
import { gemTier, TICK_HZ } from '../public/shared/content.js';
import { angle, distance, point, round } from './smithy-native.js';
import { count } from './arsenal-effects.js';

const GAP = 52, SPEED = 700, POWER = .30;
const active = c => c.room.forgeLevels && c.h.hero === 'spearmaiden' && c.id === 'spear' && c.b.ranks;

export function dash(room, h) {
	if (h.arsenalState?.evo) h.arsenalState.evo = null;
}

function track(v, h, old, len) {
	if (len < .01) return;
	v.path.unshift({ ...old, len });
	v.points = [];
	let start = h, walked = 0, i = 0;
	for (const end of v.path) {
		i++;
		while (v.points.length < 2 && walked + end.len >= GAP * (v.points.length + 1)) {
			const u = (GAP * (v.points.length + 1) - walked) / end.len;
			v.points.push({ x: start.x + (end.x - start.x) * u, y: start.y + (end.y - start.y) * u });
		}
		if (v.points.length === 2 || i === 64) break;
		walked += end.len;
		start = end;
	}
	v.path.length = i;
}

export function fire(c, src, api) {
	if (!active(c) || c.kind !== 'main') return;
	const { h, room, s, a, range } = c, v = s.evo;
	if (!v?.points.length || distance(h, s.old) > 120 || v.epoch !== h.moveEpoch) return;
	v.a = a;
	// updatePlayers launches before tickArsenal moves the heads within this tick.
	v.fired = room.time - 1 / TICK_HZ;
	const event = ['forgefx', h.pid, 1, round(v.fired * 100), round(a * 1000), round(range), +!!c.b.hook, round(c.area * 100)];
	for (const p of v.points) {
		event.push(round(p.x), round(p.y));
		v.shots.push({ p, a, left: range, r: 10 * c.area, damage: c.power * c.mul * POWER,
			hook: !!c.b.hook, hit: new Set(), src: api.sourceFor(c) });
	}
	room.fx.push(event);
	count(h, 'ranks', v.points.length);
}

// A gem may only be claimed once. Select the first entry along the sweep,
// even if several gems are in the same tick and stored in reverse order.
function catchGem(room, h, q, length) {
	const dx = Math.cos(q.a), dy = Math.sin(q.a), reach = q.r + 5;
	let first = Infinity, chosen = null;
	for (const g of room.gems) {
		if (g.caught || (g.pull && g.pull !== h)) continue;
		const x = g.x - q.p.x, y = g.y - q.p.y, side = x * dy - y * dx;
		if (Math.abs(side) > reach) continue;
		const along = x * dx + y * dy, half = Math.sqrt(reach * reach - side * side);
		if (along + half < 0 || along - half > length || along - half >= first) continue;
		first = along - half;
		chosen = g;
	}
	if (!chosen) return;
	q.hook = false;
	chosen.caught = h; // Room.updateGems handles shared XP, cooling and flint.
	count(h, 'hook');
	const tier = gemTier(chosen.base ?? chosen.xp, chosen.gold) + (chosen.cool ? 4 : 0);
	room.fx.push(['forgefx', h.pid, 3, round(room.time * 100), round(chosen.x), round(chosen.y), tier]);
}

function advance({ room, h }, q, dt, api) {
	const len = Math.min(q.left, SPEED * dt), end = point(q.p, q.a, len);
	if (q.hook) catchGem(room, h, q, len);
	for (const e of api.nearLine(room, q.p, end, q.r)) {
		if (e.dead || q.hit.has(e.id) || api.edge(q.p, end, e) > q.r + e.r) continue;
		// Cap the secondary ram bonus in dense waves. No knockback from behind.
		const damage = q.damage * (1 + h.trait.spearRam * Math.min(q.hit.size, 3));
		q.hit.add(e.id);
		if (room.hurtEnemy(e, damage, h, q.src) > 0 && q.hit.size <= 2) {
			room.fx.push(['forgefx', h.pid, 2, round(room.time * 100), round(e.x), round(e.y)]);
		}
	}
	q.p = end;
	q.left -= len;
	return q.left > 0;
}

export function step(c, dt, old, api) {
	if (!active(c)) return;
	const { h, room, s } = c, len = distance(h, old);
	if (len > 120 || (s.evo && s.evo.epoch !== h.moveEpoch)) {
		s.evo = null;
		return;
	}
	const v = s.evo ??= { epoch: h.moveEpoch, path: [], shots: [], points: [], a: 0, aimAt: 0 };
	track(v, h, old, len);
	if (v.shots.length) v.shots = v.shots.filter(q => advance(c, q, dt, api));
	if (v.points.length && room.time >= v.aimAt) {
		const target = api.targetFor(c, h, c.k.range);
		if (target) v.a = angle(h, target);
		v.aimAt = room.time + .1;
	}
}

export function row(h, room) {
	const v = h.arsenalState?.evo;
	if (!room.forgeLevels || !h.arsenal?.ranks || !v?.points.length || h.st || h.offline) return null;
	const data = [+!!h.arsenal.hook, round(v.a * 1000), round((v.fired || 0) * 100)];
	for (const p of v.points) data.push(round(p.x), round(p.y));
	return data;
}
